// Party-popper SVG (remplace l'emoji 🎉 dans le message de déblocage)
const SVG_PARTY = '<svg viewBox="0 0 24 24" fill="none"><path d="M3 21l5.5-11 5.5 5.5z" fill="#e68c32"/><path d="M3 21l5.5-11 2.6 2.6z" fill="#d2c332"/><circle cx="15.5" cy="6" r="1.3" fill="#e04646"/><circle cx="19.5" cy="9.5" r="1.3" fill="#3c82d2"/><circle cx="18" cy="4" r="1.1" fill="#50b450"/><circle cx="21" cy="13.5" r="1.1" fill="#8c50c8"/><path d="M14 9.5l2.2-2.2M16.5 12.5l2.4-1M13.2 6.5l1.4-2.6" stroke="#d2c332" stroke-width="1.3" stroke-linecap="round"/></svg>';

function switchTab(name) {
  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('active', b.id === 'tab-' + name);
  });
  document.querySelectorAll('.tab-panel').forEach(p => {
    p.classList.toggle('active', p.id === 'panel-' + name);
  });
  try { localStorage.setItem('hanoi_tab', name); } catch(e) {}
  // Un fondu court quand on change d'onglet
  const panel = document.getElementById('panel-' + name);
  if (panel && typeof motionOK === 'function' && motionOK()) {
    panel.classList.remove('tab-enter'); void panel.offsetWidth; panel.classList.add('tab-enter');
  }
  // Relance l'auto-resize quand on arrive sur l'onglet exercices
  if (name === 'exercises') {
    document.querySelectorAll('#panel-exercises textarea').forEach(autoResize);
    if (typeof railFill === 'function') requestAnimationFrame(railFill);
  }
}

document.addEventListener('click', function(e) {
  const btn = e.target.closest('[data-tab]');
  if (btn) { e.preventDefault(); switchTab(btn.dataset.tab); }
});

// Restaure l'onglet au chargement
(function() {
  let saved = null;
  try { saved = localStorage.getItem('hanoi_tab'); } catch(e) {}
  if (saved && saved !== 'accueil') switchTab(saved);
}());

/* EXS est fourni par le bootstrap inline dans la page */

// ── état global ──────────────────────────────────────────────
// passed[id]  = true quand l'exercice est validé (test vert, ou jeu gagné pour 3-4-5)
// ex3_run     = true quand le Lancer de ex3 a réussi au moins une fois
//               → géré côté serveur Python, rechargé au démarrage
const passed  = {};
EXS.forEach(ex => passed[ex.id] = false);
let ex3_run = false;  // sera mis à jour par /api/state au chargement
let ex4_run = false;

function exById(id) { return EXS.find(e => e.id === id); }
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── construction des cartes ──────────────────────────────────
const list = document.getElementById('exList');

EXS.forEach((ex, idx) => {
  // La card elle-même
  const card = document.createElement('div');
  card.className = 'card' + (ex.unlock_after ? ' locked' : '');
  card.id = 'card-' + ex.id;
  if (ex.unlock_after) card.inert = true;   // verrouillée : ni clic, ni clavier (touche Tab)

  const hasTest   = !!ex.has_test;
  const hasLaunch = ex.has_launch;
  const hasHints  = ex.hints && ex.hints.length > 0;

  card.innerHTML = `
    <div class="card-head">
      <div class="badge" id="badge-${ex.id}">${ex.num}</div>
      <div class="card-title">${ex.title}</div>
      <span class="lock-icon">verrouillé</span>
    </div>
    <div class="instr">
      ${ex.instructions.map(l => l==='' ? '<br>' : '<div>'+l+'</div>').join('')}
    </div>
    <div class="code-lbl-row">
      <div class="code-lbl">${ex.code_label || 'Ton code Python'}</div>
      <div class="ed-tools">
        ${hasHints
          ? `<button type="button" class="tool-btn hint-btn" id="hbtn-${ex.id}"
                 onclick="showHint('${ex.id}')">💡 Indice</button>`
          : ''}
        <button type="button" class="tool-btn" onclick="resetCode('${ex.id}')"
                title="Remettre le code de départ (Ctrl+Z dans l'éditeur pour annuler)">↺ Code de départ</button>
      </div>
    </div>
    <div class="hints hidden" id="hints-${ex.id}"></div>
    <div class="saved-tip hidden" id="saved-${ex.id}">✔ Pas besoin d'enregistrer : ton code est sauvegardé tout seul à chaque touche.</div>
    <div class="code-wrap">
      <pre class="hl" id="hl${ex.id}" aria-hidden="true"><code></code></pre>
      <pre class="hl-err" id="he${ex.id}" aria-hidden="true"><code></code></pre>
      <textarea id="c${ex.id}" spellcheck="false" autocapitalize="off" autocomplete="off"
        oninput="hlUpdate('${ex.id}')" onscroll="hlSync('${ex.id}')"
        onkeydown="editorKeydown(event)">${esc(ex.starter)}</textarea>
    </div>
    <div class="code-err hidden" id="ce${ex.id}" role="alert"></div>
    <div class="card-actions">
      ${hasTest
        ? `<button class="test-btn" id="tbtn-${ex.id}" title="Raccourci : Ctrl+Entrée"
               onclick="runTest('${ex.id}')">▶ Tester</button>`
        : ''}
      ${hasLaunch
        ? `<button class="run-btn" id="lbtn-${ex.id}"
               onclick="launchEx('${ex.id}')"
               ${ex.unlock_after ? 'disabled' : ''}>
             Lancer le jeu
           </button>`
        : ''}
      <span class="kbd-tip"><kbd>Ctrl</kbd>+<kbd>Entrée</kbd> pour ${hasTest ? 'tester' : 'lancer'}</span>
    </div>
    <div class="result-line">
      ${hasTest ? `<span class="result" id="r${ex.id}" aria-live="polite"></span>` : ''}
      ${hasLaunch ? `<span class="launch-result" id="lr${ex.id}" aria-live="polite"></span>` : ''}
    </div>
    <div class="test-report hidden" id="tr${ex.id}"></div>
    <div class="console hidden" id="con${ex.id}"></div>`;

  list.appendChild(card);

  // Message "débloque d'abord l'exo précédent"
  if (ex.unlock_after) {
    const msg = document.createElement('p');
    msg.className = 'locked-msg';
    const prev = EXS[idx - 1];
    msg.textContent = `Termine l'exercice ${prev ? prev.num : '?'} d'abord !`;
    list.appendChild(msg);
  }
});

// ── auto-resize textarea ────────────────────────────────────
function autoResize(ta) {
  ta.style.height = 'auto';
  ta.style.height = ta.scrollHeight + 'px';
}
// ── sauvegarde/restauration du code via localStorage ─────────
function saveCode(exId, value) {
  try { localStorage.setItem('hanoi_code_' + exId, value); } catch(e) {}
}
function loadCode(exId, fallback) {
  try {
    const saved = localStorage.getItem('hanoi_code_' + exId);
    return (saved !== null && saved !== '') ? saved : fallback;
  } catch(e) { return fallback; }
}

// ── Coloration syntaxique Python (couche .hl sous le textarea) ──
function hlEscape(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function hlPy(src) {
  // un seul passage : commentaires, chaînes, mots-clés, fonctions intégrées, nombres
  const re = /(#[^\n]*)|("{3}[\s\S]*?"{3}|'{3}[\s\S]*?'{3}|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|\b(def|return|if|elif|else|for|while|in|and|or|not|yield|from|import|pass|break|continue|class|lambda|is|None|True|False|try|except|finally|raise|with|as|global|nonlocal|del|assert)\b|\b(print|range|len|min|max|abs|sum|list|dict|str|int|bool|enumerate|zip|reversed|sorted|isinstance)\b|\b(\d+\.?\d*)\b/g;
  let out = '', last = 0, m;
  while ((m = re.exec(src)) !== null) {
    out += hlEscape(src.slice(last, m.index));
    if (m[1]) out += '<span class="t-com">' + hlEscape(m[1]) + '</span>';
    else if (m[2]) out += '<span class="t-str">' + hlEscape(m[2]) + '</span>';
    else if (m[3]) out += '<span class="t-kw">' + hlEscape(m[3]) + '</span>';
    else if (m[4]) out += '<span class="t-bi">' + hlEscape(m[4]) + '</span>';
    else if (m[5]) out += '<span class="t-num">' + hlEscape(m[5]) + '</span>';
    last = re.lastIndex;
  }
  out += hlEscape(src.slice(last));
  return out;
}
// Ligne en erreur (gouttière en rouge), par exercice
const _errLine = {};
// Ligne active (bande dorée pâle, numéro en or) : seulement pendant qu'on écrit dans l'éditeur
const _curLine = {};
function markCurLine(exId, on) {
  const ta = document.getElementById('c' + exId), code = document.querySelector('#hl' + exId + ' code');
  if (!ta || !code) return;
  const k = on ? ta.value.slice(0, ta.selectionStart).split('\n').length : 0;
  _curLine[exId] = k;
  code.querySelectorAll('.ln-cur').forEach(e => e.classList.remove('ln-cur'));
  const el = k && code.querySelector('.ln[data-n="' + k + '"]');
  if (el) el.classList.add('ln-cur');
}
function hlUpdate(exId) {
  const ta = document.getElementById('c' + exId);
  const code = document.querySelector('#hl' + exId + ' code');
  if (!ta || !code) return;
  // Numéros de ligne : un repère vide en début de chaque ligne ; son ::before affiche
  // le numéro dans la gouttière. Il ne prend aucune place → alignement intact,
  // même quand une longue ligne passe à la ligne.
  const err = _errLine[exId] || 0, cur = _curLine[exId] || 0;
  let n = 1;
  const ln = k => '<span class="ln' + (k === err ? ' ln-err' : '') + (k === cur ? ' ln-cur' : '')
                + '" data-n="' + k + '"></span>';
  code.innerHTML = ln(1) + hlPy(ta.value).replace(/\n/g, () => '\n' + ln(++n))
                 + '\n';   // saut de ligne final : la dernière ligne garde sa hauteur
}
function hlSync(exId) {
  const ta = document.getElementById('c' + exId), pre = document.getElementById('hl' + exId);
  const preErr = document.getElementById('he' + exId);
  if (ta && pre) { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; }
  if (ta && preErr) { preErr.scrollTop = ta.scrollTop; preErr.scrollLeft = ta.scrollLeft; }
}

// ── Vérification de syntaxe « en direct » (souligné rouge façon IDE) ─────────
const _syntaxTimers = {};

// Dessine un soulignement ondulé rouge sous la ligne fautive (couche transparente
// alignée au pixel près sur le texte). errLine = 0 / null → efface le soulignement.
function hlErrUpdate(exId, errLine) {
  const layer = document.querySelector('#he' + exId + ' code');
  if (!layer) return;
  if ((_errLine[exId] || 0) !== (errLine || 0)) {
    _errLine[exId] = errLine || 0;
    hlUpdate(exId);                       // numéro de ligne en rouge dans la gouttière
  }
  if (!errLine) { layer.innerHTML = ''; return; }
  const lines = document.getElementById('c' + exId).value.split('\n');
  let out = '';
  for (let i = 0; i < lines.length; i++) {
    const esc = hlEscape(lines[i]);
    out += (i + 1 === errLine) ? '<span class="squig">' + (esc || ' ') + '</span>' : esc;
    out += '\n';
  }
  layer.innerHTML = out;
}

// Affiche (ou efface) le message d'erreur clair sous l'éditeur + le soulignement.
// source = 'syntax' (vérification en direct) ou 'test' (erreur trouvée par « Tester »).
const _errFrom = {};   // exId → {source, code} : d'où vient l'erreur affichée
function showCodeError(exId, error, source) {
  const box = document.getElementById('ce' + exId);
  const ta = document.getElementById('c' + exId);
  if (!error) {
    delete _errFrom[exId];
    if (box) { box.classList.add('hidden'); box.textContent = ''; }
    hlErrUpdate(exId, 0);
    return;
  }
  _errFrom[exId] = { source: source || 'syntax', code: ta ? ta.value : '' };
  if (box) { box.classList.remove('hidden'); box.textContent = '✗ ' + error.msg; }
  hlErrUpdate(exId, error.line);
}

async function checkSyntax(exId) {
  const ta = document.getElementById('c' + exId);
  if (!ta) return;
  if (ta.value.trim() === '') { showCodeError(exId, null); return; }
  let d;
  try {
    const res = await fetch('/api/check', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: ta.value })
    });
    d = await res.json();
  } catch { return; }   // serveur injoignable : on ne dérange pas l'élève
  // Syntaxe correcte mais erreur trouvée par « Tester » sur ce même code : on la garde
  // (sinon la vérification en direct, un peu en retard, effacerait le résultat du test).
  const from = _errFrom[exId];
  if (d.ok && from && from.source === 'test' && from.code === ta.value) return;
  showCodeError(exId, d.ok ? null : d.error, 'syntax');
}

function scheduleSyntaxCheck(exId) {
  clearTimeout(_syntaxTimers[exId]);
  _syntaxTimers[exId] = setTimeout(() => checkSyntax(exId), 450);
}

// applique l'auto-resize + restaure le code sauvegardé au chargement
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('#exList textarea').forEach(ta => {
    const exId = ta.id.replace(/^c/, '');
    ta.value = loadCode(exId, ta.value);  // restaure si sauvegardé
    autoResize(ta);
    hlUpdate(exId);                        // colore le contenu initial
    checkSyntax(exId);                     // vérifie la syntaxe du contenu initial
    ['input', 'keyup', 'click', 'focus'].forEach(t => ta.addEventListener(t, () => markCurLine(exId, true)));
    ta.addEventListener('blur', () => markCurLine(exId, false));
    renderHints(exId);                     // ré-affiche les indices déjà dévoilés
    ta.addEventListener('paste', e => {
      const raw = (e.clipboardData || window.clipboardData).getData('text');
      const clean = cleanPasted(raw);
      if (clean !== raw) { e.preventDefault(); edInsert(ta, clean); }
    });
    ta.addEventListener('input', () => {
      autoResize(ta);
      saveCode(exId, ta.value);           // sauvegarde à chaque frappe
      hlErrUpdate(exId, 0);               // retire le trait le temps de retaper
      scheduleSyntaxCheck(exId);          // re-vérifie la syntaxe (anti-rebond)
    });
  });

  // Recharge la progression depuis le serveur (survit au rechargement de la page)
  fetch('/api/state')
    .then(r => r.json())
    .then(restoreProgress)
    .catch(() => { if (typeof ptIntro === 'function') ptIntro(); });
});

// Texte collé depuis un document, un PDF ou une messagerie : on remplace ce que Python
// ne comprend pas (tabulations, espaces insécables, guillemets typographiques).
function cleanPasted(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[\u00a0\u202f\u2007\u2009]/g, ' ')
    .replace(/[\u2018\u2019\u201a\u201b\u2032\u00b4`]/g, "'")
    .replace(/[\u201c\u201d\u201e\u2033\u00ab\u00bb]/g, '"')
    .replace(/[\u200b\ufeff]/g, '');
}

// ── Éditeur : raccourcis façon IDE ──────────────────────────
// Insère du texte à la place de la sélection en passant par execCommand :
// contrairement à « ta.value = … », Ctrl+Z (annuler) continue de fonctionner.
function edInsert(ta, text) {
  ta.focus();
  let ok = false;
  try { ok = document.execCommand('insertText', false, text); } catch (e) {}
  if (!ok) {                                     // repli (navigateurs sans execCommand)
    ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
// Lignes touchées par la sélection : [début de la 1re ligne, fin de la dernière]
function edLineRange(ta) {
  const v = ta.value;
  let s = ta.selectionStart, e = ta.selectionEnd;
  if (e > s && v[e - 1] === '\n') e--;           // sélection qui finit en début de ligne
  const start = v.lastIndexOf('\n', s - 1) + 1;
  let end = v.indexOf('\n', e);
  if (end === -1) end = v.length;
  return [start, end];
}
// Remplace un bloc de lignes en conservant la sélection sur ce bloc
function edReplaceLines(ta, start, end, newText) {
  ta.setSelectionRange(start, end);
  edInsert(ta, newText);
  ta.setSelectionRange(start, start + newText.length);
}

function editorKeydown(e) {
  const ta = e.target;
  const exId = ta.id.replace(/^c/, '');
  const mod = e.ctrlKey || e.metaKey;
  if (e.isComposing) return;

  // Ctrl+Entrée : Tester (ou Lancer s'il n'y a pas de test)
  if (mod && e.key === 'Enter') {
    e.preventDefault();
    const ex = exById(exId);
    if (ex && ex.has_test) runTest(exId);
    else if (ex && ex.has_launch) launchEx(exId);
    return;
  }
  // Ctrl+S : réflexe d'enregistrement → on rassure au lieu d'ouvrir « Enregistrer sous »
  if (mod && (e.key === 's' || e.key === 'S')) {
    e.preventDefault();
    const tip = document.getElementById('saved-' + exId);
    if (tip) {
      tip.classList.remove('hidden');
      clearTimeout(tip._t); tip._t = setTimeout(() => tip.classList.add('hidden'), 3500);
    }
    return;
  }
  // Échap : sortir de l'éditeur (ensuite, Tab passe à l'élément suivant de la page)
  if (e.key === 'Escape') { ta.blur(); return; }
  // Ctrl+/ : commenter / décommenter les lignes sélectionnées
  if (mod && (e.key === '/' || e.code === 'Slash')) {
    e.preventDefault();
    const [start, end] = edLineRange(ta);
    const lines = ta.value.slice(start, end).split('\n');
    const filled = lines.filter(l => l.trim() !== '');
    const allCommented = filled.length > 0 && filled.every(l => /^\s*#/.test(l));
    const minIndent = Math.min(...filled.map(l => l.match(/^ */)[0].length), 99);
    const out = lines.map(l => {
      if (l.trim() === '') return l;
      if (allCommented) return l.replace(/^(\s*)# ?/, '$1');
      return l.slice(0, minIndent) + '# ' + l.slice(minIndent);
    }).join('\n');
    edReplaceLines(ta, start, end, out);
    return;
  }
  // Tab / Maj+Tab : indenter / désindenter (une ou plusieurs lignes)
  if (e.key === 'Tab') {
    e.preventDefault();
    const multi = ta.value.slice(ta.selectionStart, ta.selectionEnd).includes('\n');
    if (!e.shiftKey && !multi) { edInsert(ta, '    '); return; }
    const [start, end] = edLineRange(ta);
    const lines = ta.value.slice(start, end).split('\n');
    const out = lines.map(l => e.shiftKey ? l.replace(/^ {1,4}/, '') : '    ' + l).join('\n');
    edReplaceLines(ta, start, end, out);
    return;
  }
  // Entrée : garde l'indentation de la ligne, +4 espaces après « : »,
  // -4 espaces après return / pass / break / continue / raise
  if (e.key === 'Enter' && !e.shiftKey && !mod && !e.altKey) {
    e.preventDefault();
    const v = ta.value, s = ta.selectionStart;
    const lineStart = v.lastIndexOf('\n', s - 1) + 1;
    const before = v.slice(lineStart, s);
    let indent = before.match(/^ */)[0];
    const code = before.replace(/#.*$/, '').trimEnd();
    if (code.endsWith(':')) indent += '    ';
    else if (/^\s*(return|pass|break|continue|raise)\b/.test(before)) indent = indent.slice(4);
    edInsert(ta, '\n' + indent);
    return;
  }
  // Retour arrière dans l'indentation : efface 4 espaces d'un coup
  if (e.key === 'Backspace' && !mod && ta.selectionStart === ta.selectionEnd) {
    const v = ta.value, s = ta.selectionStart;
    const lineStart = v.lastIndexOf('\n', s - 1) + 1;
    const before = v.slice(lineStart, s);
    if (before.length > 0 && /^ +$/.test(before)) {
      e.preventDefault();
      const n = before.length % 4 || 4;
      ta.setSelectionRange(s - n, s);
      let ok = false;
      try { ok = document.execCommand('delete'); } catch (err) {}
      if (!ok) edInsert(ta, '');
    }
  }
}

// ── Indices progressifs ─────────────────────────────────────
function hintCount(exId) {
  try { return parseInt(localStorage.getItem('hanoi_hints_' + exId), 10) || 0; }
  catch (e) { return 0; }
}
function renderHints(exId) {
  const ex = exById(exId);
  const box = document.getElementById('hints-' + exId);
  const btn = document.getElementById('hbtn-' + exId);
  if (!ex || !box || !ex.hints || !ex.hints.length) return;
  const total = ex.hints.length;
  const n = Math.min(hintCount(exId), total);
  box.classList.toggle('hidden', n === 0);
  box.innerHTML = ex.hints.slice(0, n).map((h, i) =>
    `<div class="hint"><span class="hint-n">Indice ${i + 1}/${total}</span><div>${h}</div></div>`
  ).join('');
  if (btn) {
    btn.disabled = n >= total;
    btn.textContent = n === 0 ? `💡 Un indice ? (${total})`
                    : n >= total ? '💡 Plus d\'indice'
                    : `💡 Indice suivant (${n + 1}/${total})`;
  }
}
function showHint(exId) {
  try { localStorage.setItem('hanoi_hints_' + exId, hintCount(exId) + 1); } catch (e) {}
  renderHints(exId);
}

// ── Remettre le code de départ ──────────────────────────────
function resetCode(exId) {
  const ex = exById(exId), ta = document.getElementById('c' + exId);
  if (!ex || !ta || ta.value === ex.starter) return;
  if (!confirm('Remettre le code de départ ?\n\nTon code actuel sera remplacé. '
             + '(Tu pourras revenir en arrière avec Ctrl+Z dans l\'éditeur.)')) return;
  ta.focus();
  ta.select();
  edInsert(ta, ex.starter);          // passe par l'historique : Ctrl+Z possible
  ta.setSelectionRange(0, 0);
}

// ── collecte le code de tous les exos ───────────────────────
function codes() {
  const o = {};
  EXS.forEach(ex => o[ex.id] = document.getElementById('c'+ex.id).value);
  return o;
}

// ── déverrouillage d'un exercice ────────────────────────────
function unlock(exId, quiet) {
  const card = document.getElementById('card-' + exId);
  if (!card) return;
  card.classList.remove('locked');
  card.inert = false;
  if (typeof journeyRender === 'function') journeyRender();   // parcours de l'accueil à jour
  if (quiet && typeof sealBreak === 'function') sealBreak(card, true);   // restauration : sans effet
  // active aussi le bouton Lancer si présent
  const lb = document.getElementById('lbtn-' + exId);
  if (lb) lb.disabled = false;
  // scroll doux vers la card débloquée (pas pendant la restauration au chargement)
  if (!quiet) {
    // Avec animations : on laisse d'abord le disque voler jusqu'à la tour, puis la page
    // glisse vers l'exercice débloqué, qu'un balayage de lumière révèle.
    const wait = (typeof motionOK === 'function' && motionOK()) ? PT_FLY_MS + 250 : 100;
    setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }), wait);
    // une fois la carte à l'écran : le sceau éclate, puis le reflet de lumière la traverse
    if (typeof sealBreak === 'function') setTimeout(() => sealBreak(card), wait + 650);
    if (typeof motionUnlock === 'function') setTimeout(() => motionUnlock(card), wait + 900);
  }
}

// Marque un exercice comme validé : pastille verte + déblocage du suivant
function markPassed(id, quiet) {
  passed[id] = true;
  const card = document.getElementById('card-' + id);
  if (card) card.classList.add('passed');
  const badge = document.getElementById('badge-' + id);
  if (badge) { badge.innerHTML = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2 7l3.5 3.5L12 3" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; badge.style.background = 'var(--green)'; }
  // Tour de progression : à la restauration on l'affiche, après une réussite le disque vole.
  if (quiet) { if (typeof ptRender === 'function') ptRender(); }
  else {
    if (typeof ptFly === 'function') ptFly(id);
    if (window.hanoiSound) window.hanoiSound.gong();         // un gong, si l'ambiance sonore est allumée
    const ex = exById(id), next = EXS.find(e => !passed[e.id]);
    setStatus('ok', next ? `Exercice ${ex.num} réussi ! Passe à l'exercice ${next.num}.`
                         : 'Les 5 exercices sont réussis. Bravo !');
  }
  triggerUnlock(id, quiet);
}

// Progression enregistrée côté serveur → état des cartes au chargement
function restoreProgress(st) {
  if (!st) return;
  EXS.forEach(ex => {
    // Exos sans « Lancer » : validés par le test. Exos avec : validés par le jeu gagné.
    if (!ex.has_launch && st[ex.id + '_passed']) markPassed(ex.id, true);
    if (ex.has_launch && st[ex.id + '_unlocked']) {
      markPassed(ex.id, true);
      triggerUnlockByKey(ex.id + '_run', true);
    }
  });
  if (st.ex3_unlocked) ex3_run = true;
  if (st.ex4_unlocked) ex4_run = true;
  if (st.ex5_unlocked && typeof revealFunTab === 'function') revealFunTab();

  if (typeof ptRender === 'function') { ptRender(); ptIntro(); }
  const next = EXS.find(ex => !passed[ex.id]);
  if (EXS.some(ex => passed[ex.id])) {
    setStatus('info', next ? `Bon retour ! Reprends à l'exercice ${next.num}.`
                           : 'Tous les exercices sont réussis, bravo !');
  }
}

// ── Rapport de test : un cas par ligne, avec un mini-dessin des poteaux ──
const MB_COLORS = ['#dc4646', '#e68c32', '#d2c332', '#50b450', '#3c82d2', '#8c50c8', '#c850a0'];

function miniBoard(poles, nextMove) {
  if (!poles) return '';
  const all = ['A', 'B', 'C'].flatMap(p => poles[p] || []);
  const max = Math.max(1, ...all);
  const height = Math.max(3, all.length) * 15 + 12;
  const pole = p => {
    const disks = (poles[p] || []).map(w => {
      const pct = 28 + 72 * (w / max);
      const color = MB_COLORS[Math.max(0, Math.round(max - w)) % MB_COLORS.length];
      return `<div class="mb-disk" data-size="${w}" style="width:${pct}%;background-color:${color}" title="disque de taille ${w}">${w}</div>`;
    }).join('');
    const role = nextMove ? (nextMove[0] === p ? ' mb-src' : nextMove[1] === p ? ' mb-dst' : '') : '';
    return `<div class="mb-pole${role}"><div class="mb-stack" style="height:${height}px">`
         + `<div class="mb-rod"></div>${disks}</div><div class="mb-name">${p}</div></div>`;
  };
  return `<div class="mini-board" aria-label="état des poteaux">${pole('A')}${pole('B')}${pole('C')}</div>`;
}

function movesHtml(c) {
  const LIMIT = 64;
  const mv = c.moves || [];
  let html = mv.slice(0, LIMIT).map((m, i) => `<span class="mv">${i + 1}. ${esc(m[0])}→${esc(m[1])}</span>`).join('');
  if (mv.length > LIMIT) html += `<span class="mv more">… (${mv.length} coups)</span>`;
  if (c.next_move) html += `<span class="mv bad">${mv.length + 1}. ${esc(c.next_move[0])}→${esc(c.next_move[1])} ✗</span>`;
  return html;
}

function caseHtml(c, open, exId, idx) {
  const state = c.ok ? "is-ok" : (c.bonus ? "is-warn" : "is-ko");
  const icon = c.ok ? '✅' : (c.bonus ? '⚠️' : '❌');
  const showMoves = (c.moves && c.moves.length) || c.next_move;
  return `<details class="rep-case ${state}"${open ? ' open' : ''}>
    <summary>
      <span class="rep-ic">${icon}</span>
      <span class="rep-lbl">${esc(c.label)}</span>
      <code class="rep-call">${esc(c.call)}</code>
      <span class="rep-arrow">→</span>
      <code class="rep-got">${esc(c.got)}</code>
    </summary>
    <div class="rep-body">
      ${miniBoard(c.poles, c.next_move)}
      <div class="rep-info">
        <div class="rep-row"><span class="k">Appel</span><code>${esc(c.call)}</code></div>
        <div class="rep-row"><span class="k">Attendu</span><code>${esc(c.expected)}</code></div>
        <div class="rep-row"><span class="k">Obtenu</span><code>${esc(c.got)}</code></div>
        ${showMoves ? `<div class="rep-row"><span class="k">Coups</span><span class="moves">${movesHtml(c)}</span></div>` : ''}
        ${c.hint ? `<div class="rep-hint">💡 ${esc(c.hint)}</div>` : ''}
        ${showMoves && exId
          ? `<div><button type="button" class="replay-btn" data-ex="${exId}" data-idx="${idx}"
                  onclick="replayCase(this)">▶ Revoir la partie</button></div>`
          : ''}
      </div>
    </div>
  </details>`;
}

function renderReport(exId, d) {
  const box = document.getElementById('tr' + exId);
  if (!box) return;
  const cases = d.cases || [], warns = d.warnings || [];
  if (!cases.length && !warns.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  // On ouvre le premier cas raté (bloquant de préférence), les autres restent repliés.
  const firstKo = cases.find(c => !c.ok && !c.bonus) || cases.find(c => !c.ok);
  const main = cases.filter(c => !c.bonus), bonus = cases.filter(c => c.bonus);
  const nOk = main.filter(c => c.ok).length;
  let html = warns.map(w => `<div class="rep-warn">${esc(w)}</div>`).join('');
  _reportCases[exId] = cases;                      // pour « Revoir la partie »
  const at = c => cases.indexOf(c);
  if (main.length) {
    html += `<div class="rep-title"><span>Cas testés : <span class="rep-count" data-to="${nOk}" data-total="${main.length}">${nOk}</span>/${main.length} réussi${nOk > 1 ? 's' : ''}</span>`
          + `<span class="rep-tip">clique sur un cas pour voir le détail</span></div>`;
    html += main.map(c => caseHtml(c, c === firstKo, exId, at(c))).join('');
  }
  if (bonus.length) {
    html += `<div class="rep-title rep-bonus">Pour aller plus loin <span class="rep-tip">ces cas ne bloquent pas l'exercice</span></div>`;
    html += bonus.map(c => caseHtml(c, c === firstKo, exId, at(c))).join('');
  }
  box.innerHTML = html;
  box.classList.remove('hidden');
  if (typeof motionReport === 'function') motionReport(box);
}

// Ce que l'élève a affiché avec print()
function renderConsole(exId, text, when) {
  const box = document.getElementById('con' + exId);
  if (!box) return;
  if (!text) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.innerHTML = `<div class="con-head">🖨️ Ce que ton code a affiché avec <code>print()</code> ${when}</div>`
                + `<pre>${esc(text)}</pre>`;
  box.classList.remove('hidden');
}

// ── teste un exercice ────────────────────────────────────────
function isLocked(id) {
  const card = document.getElementById('card-' + id);
  return !card || card.classList.contains('locked');
}

const _testing = {};   // exId → test en cours (évite 10 tests si on martèle Ctrl+Entrée)
async function runTest(id) {
  const r = document.getElementById('r' + id);
  const btn = document.getElementById('tbtn-' + id);
  if (!r || isLocked(id) || _testing[id]) return;
  _testing[id] = true;
  try { await runTestNow(id, r, btn); } finally { _testing[id] = false; }
}
async function runTestNow(id, r, btn) {
  r.className = 'result run';
  r.textContent = '⏳ Test en cours…';
  if (btn) btn.disabled = true;

  let d;
  try {
    const res = await fetch('/api/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ex_id: id, codes: codes() })
    });
    d = await res.json();
  } catch {
    r.className = 'result err';
    r.textContent = '❌ Serveur inaccessible. Le programme python tp_hanoi.py est-il toujours lancé ?';
    if (btn) btn.disabled = false;
    return;
  }
  if (btn) btn.disabled = false;

  const ex = exById(id);
  r.className = 'result ' + (d.ok ? 'ok' : 'err');
  r.textContent = d.message + (d.ok && ex.has_launch
    ? ' Clique maintenant sur « Lancer le jeu » pour voir ton bot jouer et valider l\'exercice.'
    : '');
  renderReport(id, d);
  renderConsole(id, d.console, 'pendant le test');

  // Erreur localisée : soulignée dans le bon éditeur (parfois un exercice précédent)
  if (d.error && d.error.line) {
    showCodeError(d.error.ex_id || id, { line: d.error.line, msg: d.error.msg }, 'test');
  } else if (d.ok) {
    showCodeError(id, null);
  }

  // Exos 1-2 : le test valide l'exercice. Exos 3-5 : c'est le jeu gagné qui valide.
  if (d.ok && !ex.has_launch && !passed[id]) markPassed(id);
}

// Détermine quel exo débloquer après un succès
function triggerUnlock(doneId, quiet) {
  EXS.forEach(ex => {
    if (ex.unlock_after === doneId) unlock(ex.id, quiet);
  });
}

// ── lancer pygame depuis une card ────────────────────────────
let _launching = null;   // exercice dont la fenêtre de jeu est ouverte
async function launchEx(id) {
  const btn = document.getElementById('lbtn-' + id);
  const msg = document.getElementById('lr' + id);
  if (!btn || btn.disabled || isLocked(id)) return;
  if (_launching) {
    msg.className = 'launch-result err';
    msg.textContent = '⏳ Une fenêtre de jeu est déjà ouverte (exercice ' + exById(_launching).num
                    + ') : ferme-la d\'abord avec Échap.';
    return;
  }
  _launching = id;
  try { await launchNow(id, btn, msg); } finally { _launching = null; }
}
async function launchNow(id, btn, msg) {
  btn.disabled = true;
  msg.className = 'launch-result';
  msg.textContent = '⏳ Le jeu est ouvert dans une autre fenêtre : Espace ou clic pour jouer un coup, Entrée pour la lecture automatique, Échap pour quitter.';

  let d;
  try {
    const res = await fetch('/api/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // son : la fenêtre de jeu démarre avec ses sons si l'ambiance sonore de la page est allumée
      body: JSON.stringify({ codes: codes(), ex_id: id, son: !!(window.hanoiSound && window.hanoiSound.isOn()) })
    });
    d = await res.json();
  } catch {
    msg.className = 'launch-result err';
    msg.textContent = '❌ Serveur inaccessible.';
    btn.disabled = false;
    return;
  }
  renderConsole(id, d.console, 'pendant la partie');

  if (d.ok && d.game_success) {
    // Jeu terminé normalement (exit 0) → valide
    msg.className = 'launch-result ok';
    msg.textContent = '✅ Bravo, le jeu a fonctionné !';
    btn.disabled = false;
    markPassed(id);
    // Débloque l'exercice suivant selon lequel vient d'être validé
    if (id === 'ex3' && !ex3_run) {
      ex3_run = true;
      triggerUnlockByKey('ex3_run');
      setStatus('ok', '✅ Exercice 3 validé ! Tu peux passer au 4.');
    } else if (id === 'ex4' && !ex4_run) {
      ex4_run = true;
      triggerUnlockByKey('ex4_run');
      setStatus('ok', '✅ Exercice 4 validé ! Tu peux passer au 5.');
    } else if (id === 'ex5') {
      revealFunTab();
      const sm = document.getElementById('statusMsg');
      sm.className = 'ok';
      sm.innerHTML = '<span class="fun-ico-sm">' + SVG_PARTY + '</span> Exercice 5 réussi ! L\'onglet « Défis Fun » est débloqué !';
    } else {
      setStatus('ok', '✅ Jeu lancé avec succès !');
    }
  } else if (d.ok && !d.game_success) {
    // Le serveur a répondu mais la partie n'a pas été gagnée (exit 1)
    msg.className = 'launch-result err';
    msg.textContent = '❌ La partie n\'a pas été gagnée. Astuce : clique sur « ▶ Tester » pour voir coup par coup ce qui se passe.';
    btn.disabled = false;
    setStatus('err', '❌ Corrige ton code puis relance.');
  } else {
    msg.className = 'launch-result err';
    msg.textContent = '❌ ' + d.message;
    btn.disabled = false;
    setStatus('err', '❌ Erreur — corrige ton code puis relance.');
  }
}

function triggerUnlockByKey(key, quiet) {
  EXS.forEach(ex => {
    if (ex.unlock_after === key) unlock(ex.id, quiet);
  });
}

// ── Espace enseignant : débloque les Défis Fun avec un mot de passe ──
// Mot de passe « pseudo » (vérifié côté navigateur) — à changer au besoin.
const ADMIN_PASSWORD = 'Imperium';

function adminUnlock() {
  const inp = document.getElementById('adminPass');
  const msg = document.getElementById('adminMsg');
  if (inp.value === ADMIN_PASSWORD) {
    revealFunTab();                 // retire .hidden de l'onglet + mémorise dans localStorage
    adminClearFails();              // efface le compteur d'erreurs (plus rien à signaler)
    adminHideTab();                 // l'onglet Admin ne sert plus → on le cache
    inp.value = '';
    msg.className = 'admin-msg ok';
    msg.innerHTML = '<span class="fun-ico-sm">' + SVG_PARTY + '</span> Défis Fun débloqués !';
    switchTab('fun');
  } else {
    msg.className = 'admin-msg err';
    msg.textContent = '❌ Mot de passe incorrect.';
    adminRecordFail();              // garde une trace de la tentative ratée sur ce poste
    // secousse de la carte
    const card = document.getElementById('adminCard');
    if (card) { card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); }
    inp.focus(); inp.select();
  }
}

// ── Indicateur de tentatives ratées (sur le poste de l'élève) ──
function adminRecordFail() {
  try {
    const n = (parseInt(localStorage.getItem('hanoi_admin_fails'), 10) || 0) + 1;
    localStorage.setItem('hanoi_admin_fails', n);
    localStorage.setItem('hanoi_admin_last_fail', Date.now());
  } catch (e) {}
  adminRenderFails();
}

function adminRenderFails() {
  let n = 0, last = 0;
  try {
    n = parseInt(localStorage.getItem('hanoi_admin_fails'), 10) || 0;
    last = parseInt(localStorage.getItem('hanoi_admin_last_fail'), 10) || 0;
  } catch (e) {}

  // Carré rouge sur l'onglet Admin — masqué tant qu'aucune tentative ratée.
  const badge = document.getElementById('adminBadge');
  if (badge) {
    badge.textContent = n;
    badge.classList.toggle('hidden', n === 0);
  }

  // Avertissement dans la carte (visible dès la 1re tentative, sans réinitialisation possible)
  const box = document.getElementById('adminFails');
  if (box) {
    if (n === 0) { box.classList.add('hidden'); box.innerHTML = ''; }
    else {
      box.classList.remove('hidden');
      const when = last ? new Date(last).toLocaleString('fr-FR') : '';
      box.innerHTML =
        '⚠️ <b>' + n + ' tentative' + (n > 1 ? 's' : '') + ' incorrecte' + (n > 1 ? 's' : '') +
        '</b> sur ce poste' + (when ? ' — dernière le ' + when : '');
    }
  }
}

// Efface toute trace de tentatives ratées (après un déblocage réussi).
function adminClearFails() {
  try {
    localStorage.removeItem('hanoi_admin_fails');
    localStorage.removeItem('hanoi_admin_last_fail');
  } catch (e) {}
  adminRenderFails();
}

// Cache l'onglet Admin (devenu inutile une fois les Défis Fun débloqués).
function adminHideTab() {
  const t = document.getElementById('tab-admin');
  if (t) t.classList.add('hidden');
}

// Au chargement : affiche le compteur, et masque l'onglet si Fun déjà débloqué.
document.addEventListener('DOMContentLoaded', () => {
  adminRenderFails();
  try { if (localStorage.getItem('hanoi_fun_unlocked') === '1') adminHideTab(); } catch (e) {}
});

// ── statut en haut ────────────────────────────────────────────
function setStatus(type, txt) {
  const el = document.getElementById('statusMsg');
  el.className = type;
  el.textContent = txt;
}


// ── docs nav observer ──────────────────────────────────────────

// Active le lien de navigation correspondant à la section visible
const links = document.querySelectorAll('.nav-link');
const sections = document.querySelectorAll('.doc-section');

const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      links.forEach(l => l.classList.remove('active'));
      const active = document.querySelector('.nav-link[href="#' + entry.target.id + '"]');
      if (active) active.classList.add('active');
    }
  });
}, { threshold: 0.3 });

sections.forEach(s => observer.observe(s));
