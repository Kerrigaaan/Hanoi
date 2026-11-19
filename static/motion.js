// ───────── Motion design du TP ─────────
// Un seul langage de mouvement, celui du jeu : un disque de Hanoï MONTE, GLISSE,
// puis REDESCEND. On l'utilise pour :
//   • la tour de progression (un disque par exercice réussi, qui vole jusqu'à la tour) ;
//   • « Revoir la partie » dans le rapport de test (les coups du bot, rejoués).
// Si l'ordinateur demande moins d'animations (prefers-reduced-motion), tout est instantané.

const PT_COLORS = ['#dc4646', '#e68c32', '#d2c332', '#50b450', '#3c82d2', '#8c50c8', '#c850a0'];
const EASE_MOVE = 'cubic-bezier(.45,.05,.3,1)';
const EASE_LAND = 'cubic-bezier(.34,1.56,.64,1)';

function motionOK() {
  return !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      && typeof Element.prototype.animate === 'function';
}

// Trajet « disque de Hanoï » de (x0, y0) à (x1, y1) : courbe de Bézier dont les points de
// contrôle sont à la verticale du départ et de l'arrivée → monte, glisse, redescend.
function hanoiPath(x0, y0, x1, y1, lift, steps = 22) {
  const top = Math.min(y0, y1) - lift;
  const P = [[x0, y0], [x0, top], [x1, top], [x1, y1]];
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    const b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    pts.push([b[0] * P[0][0] + b[1] * P[1][0] + b[2] * P[2][0] + b[3] * P[3][0],
              b[0] * P[0][1] + b[1] * P[1][1] + b[2] * P[2][1] + b[3] * P[3][1]]);
  }
  return pts;
}

// Fait arriver `el` à sa place actuelle en partant du décalage (dx, dy), en arc.
function arcInto(el, dx, dy, lift, duration, delay = 0) {
  const frames = hanoiPath(dx, dy, 0, 0, lift).map(([x, y]) => ({ transform: `translate(${x}px, ${y}px)` }));
  return el.animate(frames, { duration, delay, easing: EASE_MOVE, fill: 'backwards' }).finished.catch(() => {});
}

// Petit « écrasement » à l'atterrissage : on sent le poids du disque.
function landSquash(el, strength = 1) {
  if (!motionOK()) return;
  el.animate([
    { transform: `scaleX(${1 + .22 * strength}) scaleY(${1 - .35 * strength})` },
    { transform: `scaleX(${1 - .05 * strength}) scaleY(${1 + .08 * strength})`, offset: .55 },
    { transform: 'none' }
  ], { duration: 340, easing: 'ease-out' });
}

// ═════════ La tour de progression ═════════
// Un disque par exercice : l'exercice 1 est la base (le plus grand), le 5 le sommet.
function ptBuild(el) {
  const n = EXS.length;
  el.innerHTML = '<div class="pt-rod"></div><div class="pt-base"></div>' +
    EXS.map((ex, i) => {
      const w = 100 - i * (56 / Math.max(1, n - 1));
      return `<div class="pt-slot" data-ex="${ex.id}" style="--w:${w}%;--c:${PT_COLORS[i % PT_COLORS.length]};--i:${i}"></div>`;
    }).join('');
}

function ptCount() { return EXS.filter(ex => passed[ex.id]).length; }

function ptRender() {
  const done = ptCount(), total = EXS.length;
  if (typeof window.decorProgress === 'function') window.decorProgress(done);   // la pagode de l'accueil suit
  document.querySelectorAll('.ptower').forEach(t => {
    t.querySelectorAll('.pt-slot').forEach(s => {
      if (!s.classList.contains('pt-flying')) s.classList.toggle('on', !!passed[s.dataset.ex]);
    });
    const label = `Ta tour : ${done} exercice${done > 1 ? 's' : ''} réussi${done > 1 ? 's' : ''} sur ${total}`;
    t.setAttribute('aria-label', label);
    t.title = label;
  });
  const c = document.getElementById('ptCount');
  if (c) c.textContent = `${done}/${total}`;
  const head = document.getElementById('ptower');
  if (head) {
    head.classList.toggle('pt-complete', done === total);
    if (done === total) head.title = 'Ta tour est complète : clique pour revoir la cérémonie';
  }
  if (typeof railFill === 'function') railFill();
  if (typeof journeyRender === 'function') journeyRender();
  const cap = document.getElementById('ptCaption');
  if (cap) {
    cap.textContent = done === 0 ? 'Chaque exercice réussi ajoute un disque à ta tour.'
                    : done === total ? 'Ta tour est complète. Bravo !'
                    : `Ta tour a ${done} disque${done > 1 ? 's' : ''} sur ${total}. Continue !`;
  }
}

// D'où part le disque : là où l'élève regarde (le message de réussite, le bouton),
// sinon la pastille de l'exercice. On prend le premier élément visible à l'écran.
function ptOrigin(exId) {
  const ids = ['lr' + exId, 'r' + exId, 'lbtn-' + exId, 'tbtn-' + exId, 'badge-' + exId];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (!el || (el.classList.contains('result') || el.classList.contains('launch-result')) && !el.textContent.trim()) continue;
    const r = el.getBoundingClientRect();
    if (r.width && r.bottom > 64 && r.top < window.innerHeight) return el;
  }
  return document.getElementById('badge-' + exId);
}

// Durée du vol (ms) : sert aussi à faire défiler la page APRÈS l'atterrissage.
const PT_FLY_MS = 1150;

// Le grand moment : le disque de l'exercice s'envole et vient se poser sur la tour.
function ptFly(exId) {
  const origin = ptOrigin(exId);
  const tower = document.getElementById('ptower');
  const slot = tower && tower.querySelector(`.pt-slot[data-ex="${exId}"]`);
  if (!motionOK() || !origin || !slot) { ptRender(); return; }
  const b = origin.getBoundingClientRect(), s = slot.getBoundingClientRect();
  if (!s.width || !b.width) { ptRender(); return; }
  // le disque part du début du texte / du bouton, pas de son centre (un message peut être long)
  const bx = Math.min(b.left + b.width / 2, b.left + 40);

  slot.classList.add('pt-flying');            // la place reste vide jusqu'à l'atterrissage
  ptRender();
  const fly = document.createElement('div');
  fly.className = 'pt-fly';
  fly.style.cssText = `left:${s.left}px;top:${s.top}px;width:${s.width}px;height:${s.height}px;` +
                      `--c:${getComputedStyle(slot).getPropertyValue('--c')}`;
  document.body.appendChild(fly);

  const dx = bx - (s.left + s.width / 2);
  const dy = (b.top + b.height / 2) - (s.top + s.height / 2);
  const startScale = 2.4;
  const pts = hanoiPath(dx, dy, 0, 0, 26);
  const frames = pts.map(([x, y], i) => {
    const k = i / (pts.length - 1);
    const scale = startScale + (1 - startScale) * k;
    return { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: k < .06 ? k / .06 : 1 };
  });
  const flyColor = getComputedStyle(slot).getPropertyValue('--c').trim() || '#f5c15a';
  if (typeof flyTrail === 'function') flyTrail(fly, PT_FLY_MS, flyColor);    // traînée dorée
  fly.animate(frames, { duration: PT_FLY_MS, easing: 'cubic-bezier(.55,0,.25,1)' }).finished
    .catch(() => {})
    .then(() => {
      fly.remove();
      slot.classList.remove('pt-flying');
      slot.classList.add('on');
      landSquash(slot);
      tower.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-3deg)' },
                     { transform: 'rotate(2deg)' }, { transform: 'rotate(0)' }],
                    { duration: 420, easing: 'ease-out' });
      tower.classList.remove('pt-land'); void tower.offsetWidth; tower.classList.add('pt-land');
      if (typeof sparkBurst === 'function') {
        const r = slot.getBoundingClientRect();
        sparkBurst(r.left + r.width / 2, r.top + r.height / 2, [flyColor, '#ffd88a', '#fff6d8'], 18, 56);
      }
      ptRender();
      if (ptCount() === EXS.length) {
        setTimeout(ptShine, 350);
        if (typeof ceremony === 'function') setTimeout(ceremony, 1500);   // la tour est complète !
      }
    });
}

// Tour complète : un éclat lumineux remonte la tour, de la base au sommet.
function ptShine() {
  document.querySelectorAll('.ptower').forEach(t => {
    t.classList.remove('pt-shine'); void t.offsetWidth; t.classList.add('pt-shine');
  });
}

// Au chargement de l'accueil : les disques déjà gagnés tombent un à un sur la grande tour.
// C'est le seul mouvement qui se joue sans action de l'élève.
let _ptIntroDone = false;
function ptIntro() {
  if (_ptIntroDone) return;
  _ptIntroDone = true;
  const big = document.getElementById('ptowerBig');
  const home = document.getElementById('panel-accueil');
  if (!big || !motionOK() || !home || !home.classList.contains('active')) return;
  const rod = big.querySelector('.pt-rod');
  if (rod) rod.animate([{ transform: 'translateX(-50%) scaleY(0)' }, { transform: 'translateX(-50%) scaleY(1)' }],
                       { duration: 500, easing: EASE_MOVE });
  big.querySelectorAll('.pt-slot.on').forEach((s, i) => {
    s.animate([
      { transform: 'translateY(-120px)', opacity: 0 },
      { transform: 'translateY(0) scaleX(1.12) scaleY(.7)', opacity: 1, offset: .78 },
      { transform: 'none', opacity: 1 }
    ], { duration: 560, delay: 380 + i * 150, easing: 'cubic-bezier(.5,0,.75,0.4)', fill: 'backwards' });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.ptower').forEach(ptBuild);
  ptRender();
});

// ═════════ Rapport de test : les cas arrivent un par un ═════════
function motionReport(box) {
  if (!box || !motionOK()) return;
  const cases = [...box.querySelectorAll('.rep-case')];
  const STEP = 55;
  cases.forEach((el, i) => {
    el.style.animationDelay = (i * STEP) + 'ms';
    el.classList.add('rep-in');
  });
  // Le compteur « 3/9 réussis » monte en même temps que les cas apparaissent.
  box.querySelectorAll('.rep-count').forEach(span => {
    const to = parseInt(span.dataset.to, 10) || 0;
    const total = parseInt(span.dataset.total, 10) || to;
    const dur = Math.max(1, total) * STEP + 200;
    const t0 = performance.now();
    (function tick(now) {
      const k = Math.min(1, (now - t0) / dur);
      span.textContent = Math.round(to * k);
      if (k < 1) requestAnimationFrame(tick);
    })(t0);
  });
  // Le premier cas raté secoue la tête, une fois tous les cas affichés.
  const ko = box.querySelector('.rep-case.is-ko[open]');
  if (ko) {
    const delay = cases.indexOf(ko) * STEP + 360;
    setTimeout(() => { ko.classList.remove('rep-in'); ko.classList.add('rep-shake'); }, delay);
  }
}

// ═════════ « Revoir la partie » : le bot rejoue ses coups sur le mini-plateau ═════════
const _reportCases = {};     // exId → cas du dernier rapport (rempli par renderReport)

function _mbDraw(host, state, nextMove) {
  const old = host.querySelector('.mini-board');
  old.insertAdjacentHTML('beforebegin', miniBoard(state, nextMove));
  old.remove();
  return host.querySelector('.mini-board');
}

function _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function _mbMove(host, state, src, dst, dur) {
  const size = state[src][state[src].length - 1];
  const before = host.querySelector(`.mb-disk[data-size="${size}"]`);
  const r0 = before ? before.getBoundingClientRect() : null;
  state[dst].push(state[src].pop());
  const board = _mbDraw(host, state, null);
  const el = board.querySelector(`.mb-disk[data-size="${size}"]`);
  if (!el || !r0 || !motionOK()) { await _sleep(Math.max(120, dur * .6)); return; }
  const r1 = el.getBoundingClientRect(), top = board.getBoundingClientRect().top + 4;
  const lift = Math.max(6, Math.min(r0.top, r1.top) - top);
  await arcInto(el, r0.left - r1.left, r0.top - r1.top, lift, dur);
}

async function replayCase(btn) {
  const exId = btn.dataset.ex, idx = parseInt(btn.dataset.idx, 10);
  const c = (_reportCases[exId] || [])[idx];
  const host = btn.closest('.rep-body');
  if (!c || !host) return;
  if (btn._run) { btn._run.stop = true; return; }          // 2e clic = arrêter
  const run = { stop: false };
  btn._run = run;
  btn.classList.add('on');
  btn.textContent = '■ Arrêter';

  const total = ['A', 'B', 'C'].reduce((n, p) => n + (c.poles[p] || []).length, 0);
  const state = c.start ? JSON.parse(JSON.stringify(c.start))
                        : { A: Array.from({ length: total }, (_, i) => total - i), B: [], C: [] };
  const chips = host.querySelectorAll('.mv:not(.more):not(.bad)');
  const moves = c.moves || [];
  const dur = Math.max(170, Math.min(460, 9000 / Math.max(1, moves.length)));
  host.querySelector('.mini-board').classList.remove('mb-win');
  _mbDraw(host, state, null);
  await _sleep(250);
  try {
    for (let i = 0; i < moves.length && !run.stop; i++) {
      chips.forEach(ch => ch.classList.remove('now'));
      if (chips[i]) chips[i].classList.add('now');
      const [src, dst] = moves[i];
      if (!state[src] || !state[dst] || !state[src].length) break;
      await _mbMove(host, state, src, dst, dur);
    }
    if (!run.stop && c.next_move) await _mbRefuse(host, state, c.next_move);
    else if (!run.stop && c.ok) host.querySelector('.mini-board').classList.add('mb-win');
  } finally {
    chips.forEach(ch => ch.classList.remove('now'));
    btn._run = null;
    btn.classList.remove('on');
    btn.textContent = '↺ Revoir la partie';
    if (run.stop) _mbDraw(host, c.poles, c.next_move);
  }
}

// Le coup interdit : le disque se soulève, tente d'aller vers l'arrivée, refuse, revient.
async function _mbRefuse(host, state, move) {
  const [src, dst] = move;
  const bad = host.querySelector('.mv.bad');
  if (bad) bad.classList.add('now');
  const board = _mbDraw(host, state, move);
  if (!state[src] || !state[dst]) return;
  if (!state[src].length) {
    // poteau de départ vide : c'est lui qui « dit non » (il tremble)
    const pole = board.querySelectorAll('.mb-pole')[['A', 'B', 'C'].indexOf(src)];
    if (pole && motionOK()) {
      await pole.animate([
        { transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' },
        { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'none' }
      ], { duration: 600, easing: 'ease-in-out' }).finished.catch(() => {});
    }
    return;
  }
  const size = state[src][state[src].length - 1];
  const el = board.querySelector(`.mb-disk[data-size="${size}"]`);
  const target = board.querySelectorAll('.mb-pole')[['A', 'B', 'C'].indexOf(dst)];
  if (!el || !target || !motionOK()) return;
  const r = el.getBoundingClientRect(), t = target.getBoundingClientRect();
  const up = -(r.top - board.getBoundingClientRect().top - 4);
  const half = ((t.left + t.width / 2) - (r.left + r.width / 2)) * .55;
  el.classList.add('mb-bad');
  await el.animate([
    { transform: 'translate(0, 0)' },
    { transform: `translate(0, ${up}px)`, offset: .22 },
    { transform: `translate(${half}px, ${up}px)`, offset: .45 },
    { transform: `translate(${half - 6}px, ${up}px)`, offset: .52 },
    { transform: `translate(${half + 6}px, ${up}px)`, offset: .59 },
    { transform: `translate(${half - 4}px, ${up}px)`, offset: .66 },
    { transform: `translate(0, ${up}px)`, offset: .84 },
    { transform: 'translate(0, 0)' }
  ], { duration: 1500, easing: 'ease-in-out' }).finished.catch(() => {});
}

// ═════════ Déblocage d'un exercice : un balayage de lumière traverse la carte ═════════
function motionUnlock(card) {
  if (!card || !motionOK()) return;
  card.classList.remove('unlocking'); void card.offsetWidth;
  card.classList.add('unlocking');
  setTimeout(() => card.classList.remove('unlocking'), 1400);
}

// ═════════ Accueil : la scène du temple ═════════
// Les étoiles scintillent doucement, et sur le plateau les disques se résolvent tout seuls,
// lentement, comme les moines de la légende : A → C, puis C → A, à l'infini.
// La scène se met en pause quand on ne la voit pas (autre onglet, fenêtre cachée).
function stageStars() {
  const box = document.querySelector('.stage-stars');
  if (!box || box.childElementCount) return;
  let seed = 7;                                     // pseudo-hasard stable : même ciel à chaque visite
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 34; i++) {                   // le gros du ciel est peint par decor.js
    const s = document.createElement('i');
    s.className = 'star';
    const size = rnd() < .12 ? 2.2 : (rnd() < .5 ? 1.5 : 1.1);
    s.style.cssText = `left:${(rnd() * 100).toFixed(2)}%;top:${(rnd() * 100).toFixed(2)}%;` +
      `width:${size}px;height:${size}px;--o:${(.45 + rnd() * .5).toFixed(2)};` +
      `--d:${(3 + rnd() * 5).toFixed(1)}s;--delay:${(-rnd() * 6).toFixed(1)}s`;
    box.appendChild(s);
  }
}

function stageVisible() {
  const home = document.getElementById('panel-accueil');
  const stage = document.getElementById('heroStage');
  if (document.hidden || !home || !home.classList.contains('active') || !stage) return false;
  const r = stage.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight;
}

function stageSolve(n, from, to, via, out) {
  if (n === 0) return out;
  stageSolve(n - 1, from, via, to, out);
  out.push([from, to]);
  stageSolve(n - 1, via, to, from, out);
  return out;
}

async function stageRun() {
  const board = document.getElementById('stageBoard');
  if (!board || board.dataset.running) return;
  board.dataset.running = '1';
  const pegs = [...board.querySelectorAll('.stage-peg')];
  const N = 5;
  for (let s = N; s >= 1; s--) {
    const d = document.createElement('div');
    d.className = 'stage-disk';
    d.dataset.size = s;
    d.style.width = (30 + 62 * (s / N)) + '%';
    d.style.setProperty('--c', PT_COLORS[N - s]);
    pegs[0].appendChild(d);
  }
  if (!motionOK()) return;                          // moins d'animations : la tour reste posée
  await _sleep(0);                                  // laisse spectacle.js préparer l'ouverture
  await (window.heroIntroDone || Promise.resolve()); // on attend la fin de l'ouverture
  await _sleep(1100);
  let from = 0, to = 2;
  for (;;) {
    for (const [a, b] of stageSolve(N, from, to, 1, [])) {
      while (!stageVisible()) await _sleep(600);
      const disk = pegs[a].lastElementChild;
      if (!disk) continue;
      const r0 = disk.getBoundingClientRect();
      pegs[b].appendChild(disk);
      const r1 = disk.getBoundingClientRect();
      const lift = Math.max(20, Math.min(r0.top, r1.top) - board.getBoundingClientRect().top + 26);
      await arcInto(disk, r0.left - r1.left, r0.top - r1.top, lift, 760);
      landSquash(disk, .45);
      await _sleep(380);
    }
    await _sleep(2400);                             // la tour est arrivée : on la contemple
    [from, to] = [to, from];
  }
}

// ═════════ Accueil : le parcours des 5 exercices ═════════
function journeyRender() {
  const list = document.getElementById('journey');
  if (!list || typeof EXS === 'undefined') return;
  const nowEx = EXS.find(ex => !passed[ex.id] && !isLocked(ex.id));
  list.innerHTML = EXS.map(ex => {
    const done = !!passed[ex.id], locked = !done && isLocked(ex.id);
    const now = nowEx && nowEx.id === ex.id;
    const cls = done ? 'is-done' : now ? 'is-now' : locked ? 'is-locked' : '';
    const state = done ? 'Réussi' : now ? 'À toi de jouer' : locked ? 'Verrouillé' : 'Ouvert';
    const node = done ? '✓' : ex.num;
    const title = ex.title.replace(/\b(is_game_over|is_move_valid|play_rec|play)\b/g, '<code>$1()</code>');
    return `<li class="jstep ${cls}" data-ex="${ex.id}" ${locked ? '' : 'tabindex="0" role="button"'}>
              <span class="jnode">${node}</span><span class="jtitle">${title}</span>
              <span class="jstate">${state}</span></li>`;
  }).join('');
}
function journeyGo(exId) {
  if (isLocked(exId)) return;
  switchTab('exercises');
  const card = document.getElementById('card-' + exId);
  if (card) setTimeout(() => card.scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' }), 60);
}
document.addEventListener('click', e => {
  const step = e.target.closest('.jstep');
  if (step) journeyGo(step.dataset.ex);
});
document.addEventListener('keydown', e => {
  const step = e.target.closest && e.target.closest('.jstep');
  if (step && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); journeyGo(step.dataset.ex); }
});

document.addEventListener('DOMContentLoaded', () => {
  stageStars();
  stageRun();
  journeyRender();
  // Les polices embarquées changent la largeur du code : on recale les éditeurs une fois chargées.
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      document.querySelectorAll('#exList textarea').forEach(ta => {
        if (typeof autoResize === 'function') autoResize(ta);
        if (typeof hlUpdate === 'function') hlUpdate(ta.id.replace(/^c/, ''));
      });
    });
  }
});
