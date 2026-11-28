// ───────── Ambiance sonore (coupée par défaut) ─────────
// Tout est fabriqué par le navigateur (Web Audio), aucun fichier à télécharger :
//   • l'ambiance : le clapotis de l'eau, des grillons, un carillon de temps en temps ;
//   • un petit bloc de bois quand on clique un bouton ;
//   • un gong quand un niveau est réussi.
// Le bouton de l'en-tête l'allume ou l'éteint ; le choix est mémorisé. Pensé pour la classe :
// rien ne sonne tant que l'élève ne l'a pas allumé lui-même.

(function () {
'use strict';
const KEY = 'hanoi_son';
let ctx = null, master = null, ambient = null, timers = [];
let on = (() => { try { return localStorage.getItem(KEY) === 'on'; } catch (e) { return false; } })();

function audio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = .9;
  master.connect(ctx.destination);
  return ctx;
}
function noiseBuffer(seconds, brown) {
  const c = audio(), n = Math.floor(c.sampleRate * seconds), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) { last = (last + .02 * w) / 1.02; d[i] = last * 3.2; } else d[i] = w;
  }
  return buf;
}

// ── L'ambiance de la nuit
function startAmbient() {
  const c = audio();
  if (!c || ambient) return;
  ambient = c.createGain();
  ambient.gain.setValueAtTime(0, c.currentTime);
  ambient.gain.linearRampToValueAtTime(1, c.currentTime + 2.5);
  ambient.connect(master);
  // le clapotis : un bruit sourd, filtré, qui enfle et retombe comme de petites vagues
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(6, true); src.loop = true;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
  const wave = c.createGain(); wave.gain.value = .05;
  const lfo = c.createOscillator(), lfoGain = c.createGain();
  lfo.frequency.value = .16; lfoGain.gain.value = .03;
  lfo.connect(lfoGain); lfoGain.connect(wave.gain);
  src.connect(lp); lp.connect(wave); wave.connect(ambient);
  src.start(); lfo.start();
  ambient._nodes = [src, lfo];
  // les grillons, et le carillon
  const cricket = () => {
    if (!ambient) return;
    chirp(4300 + Math.random() * 500, (Math.random() - .5) * 1.4);
    timers.push(setTimeout(cricket, 700 + Math.random() * 1600));
  };
  const chime = () => {
    if (!ambient) return;
    const notes = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093];
    const k = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < k; i++) setTimeout(() => bell(notes[Math.floor(Math.random() * notes.length)], .028), i * (180 + Math.random() * 260));
    timers.push(setTimeout(chime, 5000 + Math.random() * 7000));
  };
  timers.push(setTimeout(cricket, 900), setTimeout(chime, 3000));
}
function stopAmbient() {
  timers.forEach(clearTimeout); timers = [];
  if (!ambient || !ctx) return;
  const a = ambient; ambient = null;
  a.gain.cancelScheduledValues(ctx.currentTime);
  a.gain.setValueAtTime(a.gain.value, ctx.currentTime);
  a.gain.linearRampToValueAtTime(0, ctx.currentTime + .6);
  setTimeout(() => { (a._nodes || []).forEach(n => { try { n.stop(); } catch (e) { /* déjà arrêté */ } }); a.disconnect(); }, 700);
}
function chirp(freq, pan) {
  const c = ctx, t = c.currentTime, out = c.createGain();
  const p = c.createStereoPanner ? c.createStereoPanner() : null;
  out.gain.value = 0;
  if (p) { p.pan.value = pan; out.connect(p); p.connect(ambient); } else out.connect(ambient);
  const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freq; o.connect(out);
  for (let i = 0; i < 3; i++) {                        // trois petites pulsations, comme un grillon
    const s = t + i * .045;
    out.gain.setValueAtTime(0, s); out.gain.linearRampToValueAtTime(.012, s + .006); out.gain.linearRampToValueAtTime(0, s + .028);
  }
  o.start(t); o.stop(t + .2);
}
function bell(freq, vol, dest) {
  const c = ctx, t = c.currentTime;
  [[1, 1], [2.76, .35], [5.4, .12]].forEach(([m, g]) => {
    const o = c.createOscillator(), e = c.createGain();
    o.type = 'sine'; o.frequency.value = freq * m;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vol * g, t + .01); e.gain.exponentialRampToValueAtTime(.0001, t + 2.6 / m + .4);
    o.connect(e); e.connect(dest || ambient || master); o.start(t); o.stop(t + 3.2);
  });
}

// ── Les bruitages
function block() {                                      // un bloc de bois, quand on clique
  if (!on || !audio() || ctx.state !== 'running') return;
  const c = ctx, t = c.currentTime;
  const o = c.createOscillator(), e = c.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(520, t + .07);
  e.gain.setValueAtTime(.09, t); e.gain.exponentialRampToValueAtTime(.0001, t + .09);
  o.connect(e); e.connect(master); o.start(t); o.stop(t + .12);
  const n = c.createBufferSource(), bp = c.createBiquadFilter(), ng = c.createGain();
  n.buffer = noiseBuffer(.05, false); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 3;
  ng.gain.setValueAtTime(.06, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .04);
  n.connect(bp); bp.connect(ng); ng.connect(master); n.start(t);
}
function gong() {                                       // un gong grave, quand un niveau est réussi
  if (!on || !audio() || ctx.state !== 'running') return;
  const c = ctx, t = c.currentTime;
  [[1, .16], [2.39, .07], [4.12, .04], [5.63, .02]].forEach(([m, g], i) => {
    const o = c.createOscillator(), e = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110 * m * 1.012, t); o.frequency.exponentialRampToValueAtTime(110 * m, t + 1.2);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + .02 + i * .01);
    e.gain.exponentialRampToValueAtTime(.0001, t + 4.5 - i * .6);
    o.connect(e); e.connect(master); o.start(t); o.stop(t + 4.8);
  });
  setTimeout(() => bell(1568, .035, master), 260);
}

// ── Le bouton de l'en-tête
const ICON_ON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
function render(btn) {
  btn.innerHTML = on ? ICON_ON : ICON_OFF;
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.title = on ? 'Couper l\'ambiance sonore' : 'Écouter l\'ambiance sonore (eau, grillons, carillon)';
  btn.setAttribute('aria-label', btn.title);
  btn.classList.toggle('on', on);
}
function set(v, btn) {
  on = v;
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* rien */ }
  if (btn) render(btn);
  if (on) {
    const c = audio();
    if (!c) return;
    c.resume().then(() => { startAmbient(); block(); }, () => {});
  } else stopAmbient();
}

document.addEventListener('DOMContentLoaded', () => {
  const right = document.querySelector('.hdr-right');
  if (!right) return;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'sound-btn'; btn.id = 'soundBtn';
  render(btn);
  right.insertBefore(btn, right.querySelector('.pt-head'));
  btn.addEventListener('click', () => set(!on, btn));
  // le son était allumé la dernière fois : il reprend au premier geste (le navigateur l'exige)
  if (on) {
    const wake = () => { document.removeEventListener('pointerdown', wake, true); if (on) set(true, btn); };
    document.addEventListener('pointerdown', wake, true);
  }
  document.addEventListener('click', e => {
    if (e.target.closest('button, .tab-btn') && !e.target.closest('#soundBtn')) block();
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else if (on) ctx.resume();
  });
});
window.hanoiSound = { gong, block, isOn: () => on };
})();
