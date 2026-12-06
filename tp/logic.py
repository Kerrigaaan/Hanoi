# Logique Python : tests, assemblage du code élève, lancement pygame
import os, sys, builtins, traceback, tempfile, subprocess, ast, textwrap, json, keyword, difflib

from tp.exercises   import EXERCISES, BONUS_BLOQUANTS
from tp.assets      import _ZERG_B64
from tp.celebration import _CELEBRATION_CODE
from tp.feedback    import fr_syntax_cause, is_recursive, is_stub, word_hint, top_level_functions

# Racine du projet et nombre de disques du jeu
BASE_DIR  = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NUM_DISKS = 3

# Le code de l'élève s'exécute dans un sous-process : un timeout l'empêche de
# geler le serveur (boucle infinie), et l'isole du process principal.
TEST_RUNNER    = os.path.join(os.path.dirname(os.path.abspath(__file__)), "_test_subprocess.py")
TEST_TIMEOUT   = 10    # secondes — filet de sécurité (chaque appel de l'élève est
                       # déjà limité à 1 s dans tests/__init__.py)
LAUNCH_TIMEOUT = 300   # secondes — partie pygame interactive (généreux), borne les runaway
_RESULT_MARKER = "__RESULT__"
# Sous-process en UTF-8 quelle que soit la locale du poste (✅, accents…)
_CHILD_ENV = dict(os.environ, PYTHONIOENCODING="utf-8")

def _result(ok, message, **extra):
    """Format de réponse du bouton « Tester » (voir tp/_test_subprocess.py)."""
    out = {"ok": ok, "message": message, "cases": [], "warnings": [],
           "error": None, "console": ""}
    out.update(extra)
    return out


def bonus_blocking(ex) -> bool:
    """Les cas « pour aller plus loin » sont-ils obligatoires pour cet exercice ?
    Priorité : variable d'environnement HANOI_BONUS_BLOQUANTS (1/0), puis la clé
    "bonus_bloquants" de l'exercice, puis la constante BONUS_BLOQUANTS (tp/exercises.py)."""
    env = os.environ.get("HANOI_BONUS_BLOQUANTS", "").strip().lower()
    if env:
        return env in ("1", "oui", "true", "yes", "on")
    return bool(ex.get("bonus_bloquants", BONUS_BLOQUANTS))


def _starter_defs(code: str) -> dict:
    """{nom: « def nom(params): »} — la première ligne de chaque fonction du starter."""
    lines = code.splitlines()
    return {name: lines[node.lineno - 1].strip()
            for name, node in top_level_functions(code).items()}


def _payload(ex, codes_by_id, **extra):
    """Données envoyées à l'exécuteur : le code de tous les exercices jusqu'à celui-ci
    (inclus), comme au lancement, pour que play() puisse utiliser is_move_valid(), etc."""
    ids = [e["id"] for e in EXERCISES]
    ids = ids[:ids.index(ex["id"]) + 1]
    payload = {
        "base_dir":     BASE_DIR,
        "ex_id":        ex["id"],
        "sources":      [[i, str(codes_by_id.get(i) or "")] for i in ids],
        "nums":         {e["id"]: e["num"] for e in EXERCISES},
        "required":     _starter_function_names(ex["starter"]),
        "starter_defs": _starter_defs(ex["starter"]),
        "checks":       ex.get("checks", []),
        "must_recurse": ex.get("must_recurse"),
    }
    payload.update(extra)
    return payload


def _call_runner(payload):
    """Lance tp/_test_subprocess.py et renvoie son résultat (dict), ou un message d'erreur."""
    tmp = None
    try:
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False)
            tmp = f.name
        proc = subprocess.run(
            [sys.executable, TEST_RUNNER, tmp],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=TEST_TIMEOUT,
            stdin=subprocess.DEVNULL,      # un input() de l'élève échoue au lieu de bloquer
            env=_CHILD_ENV,
        )
    except subprocess.TimeoutExpired:
        return _result(False, "❌ Ton code met trop de temps à répondre (plus de "
                              f"{TEST_TIMEOUT} s). As-tu une boucle qui ne s'arrête jamais "
                              "(par ex. « while True » sans yield ni return) ?")
    except Exception:
        lines = traceback.format_exc().strip().splitlines()
        last  = next((l for l in reversed(lines) if l.strip()), "Erreur inconnue")
        return _result(False, f"❌ {last}")
    finally:
        if tmp:
            try: os.unlink(tmp)
            except Exception: pass

    # Le runner écrit son résultat JSON après le marqueur (dernière occurrence).
    out = proc.stdout or ""
    idx = out.rfind(_RESULT_MARKER)
    if idx == -1:
        err  = (proc.stderr or "").strip().splitlines()
        last = err[-1] if err else "Erreur inconnue lors du test."
        if "No module named 'pygame'" in (proc.stderr or ""):
            last = ("pygame n'est pas installé pour ce Python. Lance « bash setup.sh », puis "
                    "« source .venv/bin/activate » avant « python tp_hanoi.py ».")
        return _result(False, f"❌ {last}")
    try:
        return json.loads(out[idx + len(_RESULT_MARKER):])
    except Exception:
        return _result(False, "❌ Erreur inattendue lors du test.")


def run_test(ex_id, codes_by_id):
    """Teste l'exercice `ex_id` dans un sous-process et renvoie un rapport détaillé :
    {ok, message, cases (un par cas testé), warnings, error {ex_id, line, msg}, console}.
    """
    ex = next((e for e in EXERCISES if e["id"] == ex_id), None)
    if not ex:
        return _result(False, "Exercice introuvable.")
    if not ex.get("checks"):
        return _result(True, "Testé au lancement du jeu.")
    result = _call_runner(_payload(ex, codes_by_id, bonus_blocking=bonus_blocking(ex)))
    return _result(bool(result.get("ok")), result.get("message", ""),
                   **{k: result[k] for k in ("cases", "warnings", "error", "console")
                      if k in result})


# ── Vérification de syntaxe « à la volée » pour l'éditeur ────────────────────
# (la traduction des messages vit dans tp/feedback.py, partagée avec les tests)
_fr_syntax_cause = fr_syntax_cause


# Fonctions du TP qu'un exercice peut appeler alors qu'elles sont écrites dans un
# AUTRE exercice (fusionnées seulement au lancement). On ne doit donc pas les
# signaler comme « inconnues » dans l'éditeur.
_TP_NAMES = {"is_move_valid", "is_game_over", "play", "play_rec"}
# Noms fournis automatiquement (annoncés sur la page d'accueil).
_PROVIDED_NAMES = {"Dict", "Iterator", "Tuple", "Pole", "Disk"}


def _collect_defined_names(tree: ast.AST) -> set:
    """Tous les noms « définis » par le code : params, variables affectées,
    fonctions, classes, imports, cibles de boucles/compréhensions, etc."""
    defined = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            defined.add(node.name)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)):
            a = node.args
            for arg in (*a.posonlyargs, *a.args, *a.kwonlyargs):
                defined.add(arg.arg)
            if a.vararg: defined.add(a.vararg.arg)
            if a.kwarg:  defined.add(a.kwarg.arg)
        elif isinstance(node, (ast.Import, ast.ImportFrom)):
            for n in node.names:
                defined.add((n.asname or n.name).split(".")[0])
        elif isinstance(node, (ast.Global, ast.Nonlocal)):
            defined.update(node.names)
        elif isinstance(node, ast.ExceptHandler) and node.name:
            defined.add(node.name)
        elif isinstance(node, ast.Name) and isinstance(node.ctx, (ast.Store, ast.Del)):
            # affectations, cibles de for/with/compréhensions, walrus…
            defined.add(node.id)
    return defined


def _check_unknown_names(tree: ast.AST):
    """Repère un nom utilisé mais jamais défini (faute de frappe sur un mot-clé
    ou un nom), façon VSCode. Retourne {"line","col","msg"} ou None."""
    # En présence d'un import étoilé (from x import *), on ne peut pas connaître
    # les noms importés : on s'abstient pour ne pas signaler à tort.
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and any(n.name == "*" for n in node.names):
            return None

    defined  = _collect_defined_names(tree)
    builtin  = set(dir(builtins))
    allowed  = (builtin | set(keyword.kwlist) | _TP_NAMES | _PROVIDED_NAMES | defined
                | {"__name__", "__doc__"})
    vocab    = builtin | set(keyword.kwlist) | _TP_NAMES | _PROVIDED_NAMES | defined

    # On signale le PREMIER nom inconnu dans l'ordre du code.
    unknown = [n for n in ast.walk(tree)
               if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)
               and n.id not in allowed]
    if not unknown:
        return None
    n = min(unknown, key=lambda x: (x.lineno, x.col_offset))
    line, col = n.lineno, n.col_offset + 1
    sugg = difflib.get_close_matches(n.id, vocab, n=1, cutoff=0.8)
    hint = word_hint(n.id)
    if n.id in ("A", "B", "C"):
        msg = (f"Ligne {line} — « {n.id} » sans guillemets est vu comme une variable. "
               f"Pour parler du poteau, écris '{n.id}'.")
    elif hint:
        msg = f"Ligne {line} — {hint}"
    elif sugg:
        msg = (f"Ligne {line} — « {n.id} » n'est pas reconnu. "
               f"Voulais-tu dire « {sugg[0]} » ?")
    else:
        msg = f"Ligne {line} — « {n.id} » n'est pas reconnu (nom ou mot-clé mal écrit ?)."
    return {"line": line, "col": col, "msg": msg}


def _check_outside_function(tree: ast.AST):
    """Erreur n°1 des débutants : une ligne qui utilise poles, source… mais qui n'est pas
    décalée sous le « def » (elle est donc hors de la fonction)."""
    from tp.feedback import PARAM_NAMES
    assigned = {n.id for st in tree.body if not isinstance(st, (ast.FunctionDef, ast.ClassDef))
                for n in ast.walk(st) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)}
    for st in tree.body:
        if isinstance(st, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef,
                           ast.Import, ast.ImportFrom)):
            continue
        for n in ast.walk(st):
            if (isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)
                    and n.id in PARAM_NAMES and n.id not in assigned):
                return {"line": n.lineno, "col": n.col_offset + 1,
                        "msg": (f"Ligne {n.lineno} — cette ligne n'est pas dans la fonction "
                                f"(elle n'est pas décalée sous le « def »), donc « {n.id} » "
                                f"n'existe pas ici. Ajoute 4 espaces au début de la ligne.")}
    return None


def check_syntax(code: str) -> dict:
    """
    Vérifie le code de l'éditeur SANS l'exécuter et renvoie une erreur claire :
      1. erreur de syntaxe / d'indentation (via le parseur Python) ;
      2. sinon, nom ou mot-clé inconnu (faute de frappe, façon VSCode).
    Retourne {"ok": bool, "error": {"line", "col", "msg"} | None}.
    """
    try:
        tree = ast.parse(code or "", "<editeur>", "exec")
        # compile() (sans exécuter) voit aussi « return » / « yield » hors d'une fonction,
        # que ast.parse laisse passer.
        compile(code or "", "<editeur>", "exec")
    except SyntaxError as e:          # IndentationError / TabError en héritent
        line  = e.lineno or 1
        col   = e.offset or 1
        cause = fr_syntax_cause(e.msg, e.text, line)
        prefix = "indentation" if isinstance(e, IndentationError) else "erreur d'écriture"
        return {"ok": False,
                "error": {"line": line, "col": col,
                          "msg": f"Ligne {line} — {prefix} : {cause}."}}
    except Exception:
        # Tout autre souci au parsing : on ne dérange pas l'élève.
        return {"ok": True, "error": None}

    err = _check_outside_function(tree) or _check_unknown_names(tree)
    return {"ok": err is None, "error": err}


def _extract_functions(code: str) -> dict:
    """
    Parse le code et retourne un dict {nom_fonction: source_complète} pour les
    fonctions définies AU NIVEAU MODULE uniquement.

    On parcourt `tree.body` (et non `ast.walk`) afin d'ignorer les fonctions
    imbriquées et les méthodes de classe : les ré-émettre au niveau module
    produirait du code mal indenté (IndentationError au lancement).
    Les fonctions dont le corps est uniquement 'pass' (stubs non remplis) sont
    également ignorées.
    """
    funcs = {}
    dedented = textwrap.dedent(code)
    try:
        tree = ast.parse(dedented)
    except SyntaxError:
        return funcs
    lines = dedented.splitlines()
    for node in tree.body:
        if not isinstance(node, ast.FunctionDef):
            continue
        if is_stub(node):
            continue  # stub → ignoré
        funcs[node.name] = "\n".join(lines[node.lineno - 1:node.end_lineno])
    return funcs


def _is_recursive(code: str, func_name: str) -> bool:
    """
    True si la fonction `func_name` s'appelle elle-même quelque part dans son corps.
    Sert à imposer une vraie solution récursive (ex. 5) : une suite de `yield`
    « à la main » (itérative) ne contient aucun appel à play_rec → refusée.
    """
    return is_recursive(code, func_name)


def _starter_function_names(code: str) -> list:
    """Noms de toutes les fonctions déclarées dans un starter (stubs inclus)."""
    try:
        tree = ast.parse(textwrap.dedent(code))
    except SyntaxError:
        return []
    return [n.name for n in tree.body if isinstance(n, ast.FunctionDef)]


def _extract_imports(code: str) -> list:
    """
    Retourne les lignes source des imports de niveau module.
    Sans ça, un 'from itertools import cycle' écrit par l'élève serait
    perdu au lancement du jeu → NameError: name 'cycle' is not defined.
    """
    imports = []
    dedented = textwrap.dedent(code)
    try:
        tree = ast.parse(dedented)
    except SyntaxError:
        return imports
    lines = dedented.splitlines()
    for node in tree.body:   # uniquement le niveau module
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            imports.append("\n".join(lines[node.lineno - 1:node.end_lineno]))
    return imports


def _extract_assignments(code: str) -> list:
    """
    Retourne les lignes source des affectations de niveau module (constantes,
    tables…). Sans ça, un élève qui factorise par ex. `SEQUENCE = [...]` et s'en
    sert dans play() déclencherait un NameError au lancement (la variable serait
    perdue, seules les fonctions et les imports étant conservés).
    """
    assigns = []
    dedented = textwrap.dedent(code)
    try:
        tree = ast.parse(dedented)
    except SyntaxError:
        return assigns
    lines = dedented.splitlines()
    for node in tree.body:   # uniquement le niveau module
        if isinstance(node, (ast.Assign, ast.AnnAssign, ast.AugAssign)):
            assigns.append("\n".join(lines[node.lineno - 1:node.end_lineno]))
    return assigns



def _echo_console(text: str) -> str:
    """Recopie dans le terminal ce que l'élève a affiché, et le renvoie pour la page."""
    if text:
        try:
            sys.stdout.write(text if text.endswith("\n") else text + "\n")
            sys.stdout.flush()
        except Exception:
            pass
    return text


# ── Image Zerg embarquée en base64 ──────────────────────────────────────────
# _ZERG_B64 est importé depuis tp.assets (image chargée depuis assets/zerg.png)


def launch_pygame(codes_by_id, ex_id='', sound=False):
    """
    Assemble le code élève fonction par fonction :
    - parcourt les exercices dans l'ordre
    - pour chaque fonction trouvée, la version la plus récente NON-STUB gagne
    (ex4 peut écraser ex3 si sa version est réellement implémentée)

    sound=True : les sons de la fenêtre démarrent allumés (l'ambiance sonore de la
    page était allumée au moment du lancement).

    Renvoie (ok, message, game_ok, console) — console = les print() de l'élève.
    """
    # Les fonctions propres à l'exercice lancé (celles de son starter) doivent être
    # réellement écrites par l'élève. Sinon, le jeu retomberait en silence sur les
    # versions des exercices précédents (ex. l'ancien play()), ce qui est déroutant.
    current = next((e for e in EXERCISES if e["id"] == ex_id), None)
    if current:
        # Noms des fonctions attendues = celles déclarées dans le starter (même en stub).
        required = _starter_function_names(current["starter"])
        # _extract_functions ignore les stubs (corps 'pass') : une fonction laissée
        # vide n'y figure pas → on la repère comme manquante.
        own = _extract_functions(codes_by_id.get(ex_id, ""))
        missing = [name for name in required if name not in own]
        if missing:
            noms = ", ".join(f"{n}()" for n in missing)
            return (False,
                    f"Tu n'as pas encore écrit {noms} dans l'exercice {current['num']}. "
                    f"Complète ton code avant de lancer le jeu.",
                    False, "")

    # L'exercice 5 doit être résolu de façon RÉCURSIVE : play_rec() doit s'appeler
    # elle-même. Une solution qui se contente d'enchaîner des yield (itérative, ou
    # codée en dur) n'utilise pas la récursion et n'est donc pas acceptée ici.
    if ex_id == "ex5" and not _is_recursive(codes_by_id.get("ex5", ""), "play_rec"):
        return (False,
                "L'exercice 5 doit être résolu de façon récursive : ta fonction "
                "play_rec() doit s'appeler elle-même avec « yield from play_rec(...) ». "
                "Une solution itérative (enchaîner des yield à la main) n'est pas "
                "acceptée pour cet exercice.",
                False, "")

    # Une erreur d'écriture dans un exercice nécessaire : on le dit ici, dans la page,
    # plutôt que d'ouvrir une fenêtre plein écran qui affiche une erreur en anglais.
    ids_needed = [ex["id"] for ex in EXERCISES]
    if ex_id in ids_needed:
        ids_needed = ids_needed[:ids_needed.index(ex_id) + 1]
    for eid in ids_needed:
        code = codes_by_id.get(eid) or ""
        try:
            ast.parse(code)
        except SyntaxError as e:
            num = next((x["num"] for x in EXERCISES if x["id"] == eid), eid)
            return (False,
                    f"L'exercice {num} contient une erreur d'écriture (ligne {e.lineno}) : "
                    f"corrige-la avant de lancer le jeu. Astuce : clique sur « ▶ Tester ».",
                    False, "")

    all_ids = [ex["id"] for ex in EXERCISES]
    # On ne fusionne que les exercices JUSQU'À celui qu'on lance (inclus).
    # Sinon, lancer l'exo 3 utiliserait le is_game_over strict de l'exo 4, qui ne
    # reconnaît la victoire que sur C — alors que l'algo de l'exo 3 finit sur B.
    if ex_id in all_ids:
        all_ids = all_ids[:all_ids.index(ex_id) + 1]
    merged  = {}   # nom_fonction → source
    imports = []   # imports de l'élève (dédupliqués), à conserver
    assigns = []   # constantes/variables de niveau module de l'élève, à conserver

    for eid in all_ids:
        code = codes_by_id.get(eid, "").strip()
        if not code:
            continue
        for imp in _extract_imports(code):
            if imp not in imports:
                imports.append(imp)
        for asg in _extract_assignments(code):
            if asg not in assigns:
                assigns.append(asg)
        for fname, fsrc in _extract_functions(code).items():
            merged[fname] = fsrc   # écrase seulement si non-stub

    # Les fonctions dont le jeu a besoin existent-elles (et ne sont pas laissées vides) ?
    gen_name = "play_rec" if ex_id == "ex5" else "play"
    where_written = {"is_game_over": "1 ou 4", "is_move_valid": "2", "play": "3 ou 4",
                     "play_rec": "5"}
    missing = [n for n in ("is_move_valid", "is_game_over", gen_name) if n not in merged]
    if missing:
        n = missing[0]
        return (False,
                f"Le jeu a besoin de {n}(), qui n'est pas encore écrite (exercice "
                f"{where_written[n]}). Complète-la avant de lancer le jeu.",
                False, "")

    stu_code = "\n\n".join(imports + assigns + list(merged.values()))
    # Le nom de l'exercice, affiché en haut de la fenêtre de jeu
    idx = next((i for i, e in enumerate(EXERCISES) if e["id"] == ex_id), None)
    label = f"Exercice {idx + 1} · {EXERCISES[idx]['title']}" if idx is not None else None

    script = f"""
import os
os.environ.setdefault("PYGAME_HIDE_SUPPORT_PROMPT", "hide")
import sys
sys.path.insert(0, {repr(BASE_DIR)})
import pygame

# Image Zerg embarquée
_ZERG_B64 = "{_ZERG_B64}"


# Laisse passer les print() de l'élève, mais pas plus de 20 000 caractères
# (un print dans une boucle infinie ne doit pas tout saturer).
class _CappedOut:
    def __init__(self, raw, limit=20000):
        self.raw, self.limit, self.n, self.cut = raw, limit, 0, False
    def write(self, s):
        if self.n < self.limit:
            part = s[:self.limit - self.n]
            self.raw.write(part)
            self.n += len(part)
        if self.n >= self.limit and not self.cut and s:
            self.cut = True
            self.raw.write("\\n… (affichage coupé : trop de lignes)\\n")
        return len(s)
    def flush(self):
        self.raw.flush()

sys.stdout = _CappedOut(sys.stdout)

from engine.scene import HanoiScene
from engine import Pole, Disk
from typing import Dict, Iterator, Tuple

# ── code de l'élève ──────────────────────────
{stu_code}
# ─────────────────────────────────────────────

{_CELEBRATION_CODE}

def _show_error(title, lines):
    # Fenêtre d'erreur, avant même que le jeu puisse démarrer (fonction manquante, plantage)
    import pygame
    from engine import theme as _t
    pygame.init()
    W, H = 920, 440
    screen = pygame.display.set_mode((W, H))
    pygame.display.set_caption("Tours de Hanoï — " + title)
    fond = _t.vgradient(W, H, [(0, (12, 10, 34)), (0.6, (28, 22, 66)), (1, (54, 40, 104))])
    tf, cf, hf = _t.font("titre", 32), _t.font("code", 16), _t.font("texte", 17)
    running = True
    while running:
        for ev in pygame.event.get():
            if ev.type in (pygame.QUIT, pygame.KEYDOWN, pygame.MOUSEBUTTONDOWN):
                running = False
        screen.blit(fond, (0, 0))
        _t.panel(screen, (24, 22, W - 48, H - 44), fill=(30, 18, 56, 240), border=_t.CORAIL, radius=18)
        _t.warning_icon(screen, 62, 62, 34)
        _t.text(screen, title, tf, _t.CORAIL, (92, 42))
        y = 100
        for line in [str(l) for l in lines][:9]:
            while cf.size(line)[0] > W - 110 and len(line) > 4:
                line = line[:-4] + "…"
            _t.text(screen, line, cf, _t.BRUME, (56, y), shadow=False)
            y += cf.get_linesize()
        _t.text(screen, "Corrige ton code dans la page, puis relance le jeu. Une touche ferme cette fenêtre.",
                hf, _t.BRUME2, (56, H - 66), shadow=False)
        pygame.display.flip()
        pygame.time.wait(30)
    pygame.quit()

EX_ID = "{ex_id}"
LABEL = {label!r}
SOUND_ON = {bool(sound)!r}

# ── Erreurs affichées dans la fenêtre : en français clair, comme le bouton « Tester »
try:
    from tp.feedback import _explain_message as _fr_message
    _set_error_origine = HanoiScene._set_error
    def _set_error_fr(self, game, func_name, exc):
        _set_error_origine(self, game, func_name, exc)
        if type(exc).__name__ == "BoucleInfinie":
            game['error_msg'] = f"Ta fonction {{func_name}} : {{exc}}."
        else:
            game['error_msg'] = f"Ta fonction {{func_name}} a provoqué une erreur : {{_fr_message(exc)}}"
    HanoiScene._set_error = _set_error_fr
except Exception:
    pass

# ── Chien de garde : une fonction de l'élève qui tourne en boucle (sans yield) gèlerait
# la fenêtre plein écran, sans même pouvoir quitter avec Échap. On l'interrompt au bout
# de 2 s : le jeu affiche alors un message clair. (Linux / macOS uniquement.)
import signal as _signal
class BoucleInfinie(Exception):
    pass
def _stop_boucle(signum, frame):
    raise BoucleInfinie("ta fonction tourne en boucle sans s'arrêter "
                        "(ou sans jamais faire de yield) : vérifie ta boucle while")
def _limite(fn):
    if not hasattr(_signal, "setitimer"):
        return fn
    def appel(*a, **k):
        old = _signal.signal(_signal.SIGALRM, _stop_boucle)
        _signal.setitimer(_signal.ITIMER_REAL, 2.0)
        try:
            return fn(*a, **k)
        finally:
            _signal.setitimer(_signal.ITIMER_REAL, 0)
            _signal.signal(_signal.SIGALRM, old)
    return appel
def _limite_gen(gen_fn):
    if not hasattr(_signal, "setitimer"):
        return gen_fn
    def lancer(*a, **k):
        raw = _limite(gen_fn)(*a, **k)
        if raw is None:
            return None
        try:
            it = iter(raw)
        except TypeError:
            return raw
        def coups():
            suivant = _limite(lambda: next(it))
            while True:
                try:
                    coup = suivant()
                except StopIteration:
                    return
                yield coup
        return coups()
    return lancer

try:
    # L'exo 5 demande la fonction récursive play_rec() ; les autres utilisent play().
    # Si play_rec n'est pas encore écrite, la référence lève NameError ci-dessous
    # → écran "Fonction manquante" (au lieu de gagner en silence avec l'ancien play).
    _generator = play_rec if EX_ID == 'ex5' else play
    scene = HanoiScene(
        is_move_valid=_limite(is_move_valid),
        is_game_over=_limite(is_game_over),
        move_generator=_limite_gen(_generator),
        num_disks={NUM_DISKS},
        win_pole=('C' if EX_ID in ('ex4', 'ex5') else None),
        label=LABEL,
        sound=SOUND_ON,
        win_hint=("fêter ça" if EX_ID in ('ex4', 'ex5') else "revenir au TP"),
    )
    scene.run()
    # ── Victoire ! Écran de félicitation selon l'exercice ──
    if EX_ID in ('ex4', 'ex5'):
        _show_celebration(EX_ID)
except NameError as e:
    _show_error("Fonction manquante", [
        str(e), "",
        "Assure-toi d'avoir écrit toutes les fonctions demandées !"
    ])
    sys.exit(1)
except Exception as e:
    import traceback
    lines = traceback.format_exc().strip().splitlines()
    _show_error("Erreur dans ton code", lines[-10:])
    sys.exit(1)
"""
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", suffix=".py", delete=False, encoding="utf-8") as f:
            f.write(script)
            tmp = f.name
        # stdout capturé : les print() de l'élève s'affichent aussi dans la page,
        # sous son code (et restent recopiés dans le terminal du serveur).
        result = subprocess.run([sys.executable, tmp], timeout=LAUNCH_TIMEOUT,
                                stdout=subprocess.PIPE, stdin=subprocess.DEVNULL,
                                text=True, encoding="utf-8", errors="replace",
                                env=_CHILD_ENV)
        console = _echo_console(getattr(result, "stdout", "") or "")
        game_ok = (result.returncode == 0)
        return True, "OK", game_ok, console
    except subprocess.TimeoutExpired as e:
        # Dépassement : souvent un play() sans yield qui boucle (ex. « while True »),
        # ce qui empêche même la fenêtre de s'ouvrir.
        partial = e.stdout.decode("utf-8", "replace") if isinstance(e.stdout, bytes) else (e.stdout or "")
        return (False,
                "⏱ Le jeu a été interrompu (plus de 5 min). Vérifie que ta fonction "
                "utilise bien « yield » et qu'elle finit par s'arrêter.",
                False, _echo_console(partial))
    except Exception:
        lines = traceback.format_exc().strip().splitlines()
        last  = next((l for l in reversed(lines) if l.strip()), "Erreur inconnue")
        return False, last, False, ""
    finally:
        if tmp:
            try: os.unlink(tmp)
            except Exception: pass
