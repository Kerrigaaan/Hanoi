// ───────── Spectacle : les grands moments du TP ─────────
// Même univers que le reste (le temple de nuit, les disques qui montent, glissent,
// redescendent). Les moments :
//   • l'ouverture de l'accueil, une fois par visite (on peut la passer) ;
//   • la profondeur de la scène (souris + défilement), les lanternes, l'étoile filante ;
//   • une réussite : traînée dorée derrière le disque, étincelles à l'arrivée ;
//   • le chemin des niveaux qui se remplit d'or, les sceaux qui se brisent ;
//   • la cérémonie de fin, avec feu d'artifice, quand la tour est complète.
// Si l'ordinateur demande moins d'animations, tout reste sobre et immobile.

// ═════════ Ouverture de l'accueil ═════════
window.heroIntroDone = Promise.resolve();

function heroIntro() {
  const hero = document.getElementById('heroStage');
  const home = document.getElementById('panel-accueil');
  let seen = false;
  try { seen = sessionStorage.getItem('hanoi_intro') === '1'; } catch (e) {}
  if (!hero || !home || !home.classList.contains('active') || !motionOK() || seen) return;
  try { sessionStorage.setItem('hanoi_intro', '1'); } catch (e) {}

  let resolveDone;
  window.heroIntroDone = new Promise(r => { resolveDone = r; });
  hero.classList.add('intro-play');
  // les fenêtres de la pagode s'allument une à une (décor peint par decor.js)
  if (typeof window.decorIntro === 'function') window.decorIntro(1350);

  // Les disques tombent un à un sur la première tige, du plus grand au plus petit.
  const disks = [...hero.querySelectorAll('.stage-disk')];
  const DROP_AT = 2250, STEP = 170;
  // (chute courte, qui apparaît sous le titre : les disques ne le traversent pas)
  const anims = disks.map((d, i) => d.animate([
    { transform: 'translateY(-150px)', opacity: 0 },
    { transform: 'translateY(-95px)', opacity: 1, offset: .35 },
    { transform: 'translateY(0) scaleX(1.12) scaleY(.72)', opacity: 1, offset: .8 },
    { transform: 'none', opacity: 1 }
  ], { duration: 560, delay: DROP_AT + i * STEP, easing: 'cubic-bezier(.5,0,.75,.4)', fill: 'both' }));

  let done = false;
  function finish() {
    if (done) return;
    done = true;
    clearTimeout(timer);
    hero.classList.remove('intro-play');
    anims.forEach(a => a.cancel());
    if (typeof window.decorLightsAll === 'function') window.decorLightsAll();
    hero.removeEventListener('pointerdown', finish);
    document.removeEventListener('keydown', finish);
    resolveDone();
  }
  const timer = setTimeout(finish, DROP_AT + disks.length * STEP + 760);
  hero.addEventListener('pointerdown', finish);       // un clic, une touche : on passe
  document.addEventListener('keydown', finish);
}

// ═════════ Profondeur : chaque plan suit la souris à sa vitesse ═════════
function heroParallax() {
  const hero = document.getElementById('heroStage');
  const panel = document.getElementById('panel-accueil');
  if (!hero || !panel || !motionOK()) return;
  // les plans peints par decor.js (data-depth = proximité), puis les éléments de la page
  const collect = () => {
    const out = [...hero.querySelectorAll('.scene-layer')]
      .map(el => ({ el, d: parseFloat(el.dataset.depth) || .5 }));
    [['.stage-stars', .1], ['.sky-lanterns', .55], ['.hero2-title', .62], ['.stage-board', 1]]
      .forEach(([sel, d]) => { const el = hero.querySelector(sel); if (el) out.push({ el, d }); });
    return out;
  };
  let layers = collect();
  document.addEventListener('decor:painted', () => { layers = collect(); kick(); });

  let tx = 0, ty = 0, cx = 0, cy = 0, raf = null;
  const kick = () => { if (!raf) raf = requestAnimationFrame(step); };
  hero.addEventListener('pointermove', e => {
    const r = hero.getBoundingClientRect();
    tx = ((e.clientX - r.left) / r.width - .5) * 2;
    ty = ((e.clientY - r.top) / r.height - .5) * 2;
    kick();
  });
  hero.addEventListener('pointerleave', () => { tx = 0; ty = 0; kick(); });
  panel.addEventListener('scroll', kick, { passive: true });

  function step() {
    raf = null;
    if (hero.classList.contains('intro-play')) { kick(); return; }   // pas pendant l'ouverture
    cx += (tx - cx) * .07;
    cy += (ty - cy) * .07;
    const scroll = Math.min(panel.scrollTop, 600);
    for (const L of layers) {
      // souris : les plans proches bougent plus ; défilement : les plans lointains « traînent »
      const x = -cx * 18 * L.d;
      const y = -cy * 10 * L.d + scroll * (1 - L.d) * .38;
      L.el.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
    }
    if (Math.abs(tx - cx) > .002 || Math.abs(ty - cy) > .002) kick();
  }
}

// ═════════ Lanternes célestes et étoile filante ═════════
function skyLanterns() {
  const box = document.querySelector('.sky-lanterns');
  if (!box || box.childElementCount || !motionOK()) return;
  // Elles s'élèvent depuis les deux pagodes (à droite surtout).
  const spots = [[66, 1], [73, .7], [80, .9], [87, .6], [93, .5], [12, .55], [21, .7], [56, .45]];
  spots.forEach(([x, s], i) => {
    const l = document.createElement('i');
    l.className = 'sky-lantern';
    l.style.cssText = `left:${x}%;--s:${s};--dur:${21 + i * 3.4}s;--delay:${-(i * 4.3).toFixed(1)}s;` +
                      `--sway:${(i % 2 ? -1 : 1) * (12 + i * 3)}px`;
    box.appendChild(l);
  });
}

function shootingStars() {
  const hero = document.getElementById('heroStage');
  const el = hero && hero.querySelector('.shooting-star');
  if (!el || !motionOK()) return;
  const fire = () => {
    if (stageVisible() && !hero.classList.contains('intro-play')) {
      const w = hero.clientWidth, h = hero.clientHeight;
      const x0 = w * (.4 + Math.random() * .5), y0 = h * (.04 + Math.random() * .2);
      const a = 152 + Math.random() * 16, len = 260 + Math.random() * 180, rad = a * Math.PI / 180;
      el.style.setProperty('--x0', (x0 - 150) + 'px');
      el.style.setProperty('--y0', y0 + 'px');
      el.style.setProperty('--x1', (x0 - 150 + Math.cos(rad) * len) + 'px');
      el.style.setProperty('--y1', (y0 + Math.sin(rad) * len) + 'px');
      el.style.setProperty('--a', a + 'deg');
      el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
    }
    setTimeout(fire, 7000 + Math.random() * 9000);
  };
  setTimeout(fire, 6500);
}

// ═════════ Un ciel discret derrière tous les onglets ═════════
function nightSky() {
  if (document.querySelector('.night-sky')) return;
  const sky = document.createElement('div');
  sky.className = 'night-sky';
  sky.setAttribute('aria-hidden', 'true');
  let seed = 42;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 120; i++) {
    const s = document.createElement('i');
    const size = rnd() < .1 ? 2 : (rnd() < .5 ? 1.3 : .9);
    s.style.cssText = `left:${(rnd() * 100).toFixed(2)}%;top:${(rnd() * 100).toFixed(2)}%;` +
                      `width:${size}px;height:${size}px;opacity:${(.12 + rnd() * .4).toFixed(2)}`;
    sky.appendChild(s);
  }
  document.body.prepend(sky);
}

// ═════════ Réussite : traînée dorée, étincelles ═════════
function flyTrail(el, duration, color) {
  if (!motionOK()) return;
  const t0 = performance.now();
  let last = 0;
  (function tick(now) {
    if (now - t0 > duration || !el.isConnected) return;
    if (now - last > 14) {
      last = now;
      const r = el.getBoundingClientRect();
      const d = document.createElement('i');
      d.className = 'trail-dot';
      const sz = 7 + Math.random() * 9;
      d.style.cssText = `left:${r.left + r.width / 2 + (Math.random() - .5) * r.width * .5}px;` +
                        `top:${r.top + r.height / 2 + (Math.random() - .5) * 6}px;--sz:${sz.toFixed(1)}px;--c:${color}`;
      document.body.appendChild(d);
      setTimeout(() => d.remove(), 760);
    }
    requestAnimationFrame(tick);
  })(t0);
}

function sparkBurst(x, y, colors, n = 16, spread = 70) {
  if (!motionOK()) return;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.className = 'spark';
    s.style.cssText = `left:${x}px;top:${y}px;--c:${colors[i % colors.length]}`;
    document.body.appendChild(s);
    const a = (i / n) * Math.PI * 2 + Math.random() * .4;
    const dist = spread * (.55 + Math.random() * .6);
    const dx = Math.cos(a) * dist, dy = Math.sin(a) * dist;
    s.animate([
      { transform: 'translate(0, 0) scale(1.2)', opacity: 1 },
      { transform: `translate(${dx}px, ${dy + 22}px) scale(.2)`, opacity: 0 }
    ], { duration: 650 + Math.random() * 450, easing: 'cubic-bezier(.15,.7,.3,1)' })
      .finished.then(() => s.remove(), () => s.remove());
  }
}

// ═════════ Le chemin des niveaux se remplit d'or ═════════
function railFill() {
  const list = document.getElementById('exList');
  if (!list || typeof EXS === 'undefined') return;
  let fill = list.querySelector('.rail-fill');
  if (!fill) {
    fill = document.createElement('div');
    fill.className = 'rail-fill';
    fill.setAttribute('aria-hidden', 'true');
    list.prepend(fill);
  }
  const target = EXS.find(ex => !passed[ex.id]) || EXS[EXS.length - 1];
  const first = document.getElementById('badge-' + EXS[0].id);
  const node = document.getElementById('badge-' + target.id);
  if (!first || !node || !list.offsetParent) return;          // onglet caché : on attendra
  const top0 = list.getBoundingClientRect().top;
  const a = first.getBoundingClientRect(), b = node.getBoundingClientRect();
  const top = a.top + a.height / 2 - top0, end = b.top + b.height / 2 - top0;
  fill.style.top = top + 'px';
  fill.style.height = Math.max(0, end - top) + 'px';
}

// ═════════ Sceaux des niveaux verrouillés ═════════
const SEAL_LOCK = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
  '<rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="#5a3d0c"/>' +
  '<path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" stroke="#5a3d0c" stroke-width="2.4" stroke-linecap="round"/>' +
  '<circle cx="12" cy="15.3" r="1.6" fill="#f5c15a"/></svg>';

function sealHtml(ex, prev) {
  const n = prev ? prev.num : '?';
  const how = String(ex.unlock_after || '').endsWith('_run')
    ? `Gagne la partie du niveau ${n} (bouton « Lancer le jeu ») pour ouvrir ce niveau.`
    : `Réussis le niveau ${n} pour ouvrir ce niveau.`;
  return `<div class="seal" aria-hidden="true"><div class="seal-medal">${SEAL_LOCK}</div>` +
         `<p class="seal-text">${how}</p></div>`;
}

// Le sceau éclate quand on ouvre le niveau ; le contenu sort du flou.
function sealBreak(card, quiet) {
  if (!card) return;
  const seal = card.querySelector('.seal');
  if (quiet || !seal || !motionOK()) {
    card.classList.remove('sealed');
    if (seal) seal.remove();
    return;
  }
  const medal = seal.querySelector('.seal-medal');
  const r = medal.getBoundingClientRect();
  seal.classList.add('breaking');
  setTimeout(() => sparkBurst(r.left + r.width / 2, r.top + r.height / 2,
                              ['#f5c15a', '#ffd88a', '#fff6d8', '#e68c32'], 22, 110), 200);
  setTimeout(() => card.classList.remove('sealed'), 260);
  setTimeout(() => seal.remove(), 900);
}

// ═════════ La cérémonie de fin ═════════
function ceremony() {
  if (document.querySelector('.ceremony') || typeof EXS === 'undefined') return;
  const before = document.activeElement;
  const ov = document.createElement('div');
  ov.className = 'ceremony';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-labelledby', 'cerTitle');
  const n = EXS.length;
  const funOpen = (() => { const t = document.getElementById('tab-fun'); return t && !t.classList.contains('hidden'); })();
  ov.innerHTML = `<div class="cer-scene" aria-hidden="true"></div>
    <div class="cer-inner">
      <div class="cer-tower" aria-hidden="true"><div class="cer-rod"></div><div class="cer-base"></div>
        ${EXS.map((ex, i) => `<div class="cer-disk" style="--w:${100 - i * (56 / Math.max(1, n - 1))}%;--c:${PT_COLORS[i % PT_COLORS.length]}"></div>`).join('')}
      </div>
      <h2 class="cer-title" id="cerTitle">Ta tour est complète</h2>
      <p class="cer-sub">Les ${n} niveaux sont réussis. Tu as appris à un ordinateur à résoudre
        les Tours de Hanoï : d'abord avec une boucle, puis avec la récursion.</p>
      <div class="cer-actions">
        ${funOpen ? '<button type="button" class="cta2 cer-go">Voir les Défis Fun</button>' : ''}
        <button type="button" class="cer-close">Fermer</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  // l'aube se lève sur le lac (décor peint par decor.js)
  if (typeof window.decorDawn === 'function') window.decorDawn(ov.querySelector('.cer-scene'));

  const close = (then) => {
    document.removeEventListener('keydown', onKey);
    ov.classList.add('closing');
    setTimeout(() => {
      ov.remove();
      if (typeof window.decorDawnEnd === 'function') window.decorDawnEnd();
      if (then) then(); else if (before && before.focus) before.focus();
    }, 340);
  };
  const onKey = e => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {                         // le focus reste dans la fenêtre
      const f = [...ov.querySelectorAll('button')];
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
    }
  };
  document.addEventListener('keydown', onKey);
  ov.querySelector('.cer-close').addEventListener('click', () => close());
  const go = ov.querySelector('.cer-go');
  if (go) go.addEventListener('click', () => close(() => switchTab('fun')));
  (go || ov.querySelector('.cer-close')).focus();

  if (!motionOK()) return;
  // La tour se construit disque après disque, puis le titre arrive ; le ciel s'embrase.
  ov.querySelectorAll('.cer-disk').forEach((d, i) => {
    d.animate([
      { transform: 'translateY(-360px)', opacity: 0 },
      { transform: 'translateY(0) scaleX(1.12) scaleY(.7)', opacity: 1, offset: .8 },
      { transform: 'none', opacity: 1 }
    ], { duration: 640, delay: 350 + i * 260, easing: 'cubic-bezier(.5,0,.75,.4)', fill: 'backwards' })
      .finished.then(() => {
        const r = d.getBoundingClientRect();
        sparkBurst(r.left + r.width / 2, r.top + r.height, [d.style.getPropertyValue('--c'), '#ffd88a'], 10, 60);
      }, () => {});
  });
  const t = 350 + n * 260 + 300;
  ['.cer-title', '.cer-sub', '.cer-actions'].forEach((sel, i) => {
    const el = ov.querySelector(sel);
    if (el) { el.style.animationDelay = (t + i * 160) + 'ms'; el.classList.add('cer-reveal'); }
  });
}

// Feu d'artifice aux couleurs des disques du jeu (canvas, ~60 images/s, s'arrête seul).
function fireworks(canvas, duration) {
  if (!canvas || !motionOK()) return;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const resize = () => { canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr; };
  resize();
  window.addEventListener('resize', resize);
  const COLS = ['#f5c15a', '#ffd88a', '#dc4646', '#e68c32', '#d2c332', '#50b450', '#3c82d2', '#8c50c8', '#42dca3'];
  const pick = () => COLS[(Math.random() * COLS.length) | 0];
  const rockets = [], parts = [];
  const t0 = performance.now();
  let next = 0;

  function launch() {
    rockets.push({
      x: (.12 + Math.random() * .76) * canvas.width, y: canvas.height + 10,
      vx: (Math.random() - .5) * 1.4 * dpr, vy: -(8 + Math.random() * 3.5) * dpr,
      top: (.12 + Math.random() * .32) * canvas.height, c: pick()
    });
  }
  function explode(r) {
    const count = 54 + ((Math.random() * 34) | 0), c2 = pick(), ring = Math.random() < .35;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const sp = (ring ? 3.4 : 1.2 + Math.random() * 3.4) * dpr;
      parts.push({ x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1,
                   decay: .011 + Math.random() * .012, c: Math.random() < .55 ? r.c : c2 });
    }
  }
  function frame(now) {
    if (!canvas.isConnected) { window.removeEventListener('resize', resize); return; }
    ctx.globalCompositeOperation = 'destination-out';         // les traînées s'effacent doucement
    ctx.fillStyle = 'rgba(0,0,0,.2)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'lighter';
    const elapsed = now - t0;
    if (elapsed < duration && now > next) { launch(); if (Math.random() < .35) launch(); next = now + 420 + Math.random() * 520; }
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.x += r.vx; r.y += r.vy; r.vy += .06 * dpr;
      ctx.fillStyle = r.c;
      ctx.beginPath(); ctx.arc(r.x, r.y, 2.2 * dpr, 0, Math.PI * 2); ctx.fill();
      if (r.y <= r.top || r.vy >= -1.2 * dpr) { explode(r); rockets.splice(i, 1); }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.vx *= .985; p.vy = p.vy * .985 + .05 * dpr;
      p.x += p.vx; p.y += p.vy; p.life -= p.decay;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, 1.9 * dpr, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (elapsed < duration || rockets.length || parts.length) requestAnimationFrame(frame);
    else { ctx.clearRect(0, 0, canvas.width, canvas.height); window.removeEventListener('resize', resize); }
  }
  requestAnimationFrame(frame);
}

// Pose un sceau sur chaque niveau encore verrouillé (la progression enregistrée les
// retire ensuite sans effet, cf. unlock(…, quiet) dans app.js).
function placeSeals() {
  EXS.forEach((ex, i) => {
    const card = document.getElementById('card-' + ex.id);
    if (!card || !card.classList.contains('locked') || card.querySelector('.seal')) return;
    card.classList.add('sealed');
    card.insertAdjacentHTML('beforeend', sealHtml(ex, EXS[i - 1]));
  });
}

// ═════════ Démarrage ═════════
document.addEventListener('DOMContentLoaded', () => {
  placeSeals();
  nightSky();
  heroIntro();
  heroParallax();
  skyLanterns();
  shootingStars();
  const tower = document.getElementById('ptower');
  if (tower) tower.addEventListener('click', () => { if (ptCount() === EXS.length) ceremony(); });
  const list = document.getElementById('exList');
  if (list && 'ResizeObserver' in window) new ResizeObserver(() => railFill()).observe(list);
  railFill();
});
