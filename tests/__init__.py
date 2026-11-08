"""Vérifications des exercices.

Appelées par tp/_test_subprocess.py (dans un sous-process, avec un timeout).
Chaque vérification renvoie une liste de « cas » que l'interface affiche sous
forme de liste ✅ / ❌ avec un mini-dessin des poteaux :

    {
      "label":    "Tous les disques sont sur C",
      "poles":    {"A": [], "B": [], "C": [3, 2, 1]},   # largeurs, du bas vers le haut
      "call":     "is_game_over(poles)",
      "expected": "True",
      "got":      "None",
      "ok":       False,
      "bonus":    False,          # « pour aller plus loin » : n'empêche pas la réussite
      "hint":     "Ta fonction ne renvoie rien…",
      "error":    {"ex_id": "ex1", "line": 3},           # facultatif : ligne à souligner
      "moves":    [["A", "B"], ...],                      # simulations seulement
    }

Pour ajouter un cas : compléter la liste du check concerné (une ligne par cas).
"""
import inspect
import signal
import threading
from contextlib import contextmanager

from engine import Pole, Disk
from tp import feedback
from tp.feedback import StudentTimeout

# Temps maximum (secondes) laissé à UN appel d'une fonction de l'élève.
CALL_TIMEOUT = 1.0

HARDCODE_HINT = ("Ta fonction ne doit pas supposer qu'il y a exactement 3 disques : "
                 "compte le nombre total de disques (A + B + C) et compare.")


# ── Outils ───────────────────────────────────────────────────────────────────
@contextmanager
def watchdog(seconds=CALL_TIMEOUT):
    """Interrompt (StudentTimeout) une fonction de l'élève qui ne rend pas la main.
    Utilise signal.setitimer (Linux/macOS). Ailleurs, le timeout global du
    sous-process reste le filet de sécurité."""
    usable = (hasattr(signal, "setitimer")
              and threading.current_thread() is threading.main_thread())
    if not usable:
        yield
        return

    def _stop(signum, frame):
        raise StudentTimeout()

    old = signal.signal(signal.SIGALRM, _stop)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, old)


def call_student(fn, *args):
    with watchdog():
        return fn(*args)


def make_poles(spec):
    """{"A": [3, 2, 1], "B": [], "C": []} → dict de Pole (largeurs du bas vers le haut)."""
    return {name: Pole(_disks=[Disk(width=float(w)) for w in spec.get(name, [])])
            for name in "ABC"}


def dump(poles):
    """Inverse de make_poles : l'état des poteaux, pour l'affichage."""
    def w(d):
        return int(d.width) if float(d.width).is_integer() else d.width
    return {name: [w(d) for d in poles[name]._disks] for name in "ABC"}


def tower(n):
    return list(range(n, 0, -1))


def _error_case(case, exc, current, ns_names):
    info = feedback.explain_exception(exc, current, ns_names)
    case.update(ok=False, got="💥 erreur", hint=info["msg"],
                timeout=isinstance(exc, StudentTimeout))
    if info.get("line"):
        case["error"] = {"ex_id": info["ex_id"], "line": info["line"]}
    return case


# ── Fonctions qui renvoient True / False ─────────────────────────────────────
def _bool_case(fn, call_txt, args, label, spec, expected, hint, bonus, current, ns_names):
    poles = make_poles(spec)
    before = dump(poles)
    case = {"label": label, "poles": before, "call": call_txt,
            "expected": repr(expected), "bonus": bonus}
    try:
        got = call_student(fn, poles, *args)
    except BaseException as e:                     # noqa: BLE001 — on explique tout
        return _error_case(case, e, current, ns_names)

    case["got"] = feedback.fmt_value(got)
    if dump(poles) != before:
        case.update(ok=False, hint=("Ta fonction a déplacé des disques ! Elle doit seulement "
                                    "regarder les poteaux, sans les modifier."))
    elif got is None or not isinstance(got, bool):
        case.update(ok=False, hint=bool_value_hint(fn, got))
    else:
        case["ok"] = (got == expected)
        if not case["ok"]:
            case["hint"] = hint
    return case


def bool_value_hint(fn, got):
    """Explique pourquoi la valeur renvoyée n'est pas True / False (erreurs de débutant)."""
    if inspect.isgenerator(got):
        return ("Ta fonction contient « yield » : ici il faut « return » (yield sert "
                "seulement pour play).")
    if got is None:
        info = feedback.describe_function(fn)
        if info["print"] and not info["return_value"]:
            return ("Ta fonction affiche le résultat avec print() mais ne le renvoie pas : "
                    "remplace « print(...) » par « return ... ».")
        return ("Ta fonction ne renvoie rien (None). As-tu oublié « return » ? Ou reste-t-il "
                "un chemin sans return ?")
    if isinstance(got, str) and got.strip().lower() in ("true", "false"):
        word = got.strip().capitalize()
        return (f"Ta fonction renvoie le texte {got!r} : enlève les guillemets et écris "
                f"simplement {word}.")
    return (f"Ta fonction renvoie {feedback.fmt_value(got)} ({feedback.type_fr(got)}) : "
            f"elle doit renvoyer True ou False.")


def check_is_game_over(fn, strict=False, current=None, ns_names=()):
    if strict:
        b_hint = ("Dans cette version, seule une tour complète sur C termine la partie : "
                  "une tour sur B ne compte plus.")
    else:
        b_hint = "Une tour complète sur B termine aussi la partie."
    split_hint = ("Les disques sont répartis sur plusieurs poteaux : la partie n'est pas "
                  "finie, il faut TOUS les disques sur le même poteau.")
    # (intitulé, poteaux, attendu, indice si faux, bonus)
    cases = [
        ("Tous les disques sont encore sur A", {"A": tower(3)}, False,
         "Au début, tous les disques sont sur A : la partie n'est pas finie.", False),
        ("Tous les disques sont sur B", {"B": tower(3)}, not strict, b_hint, False),
        ("Tous les disques sont sur C", {"C": tower(3)}, True,
         "Une tour complète sur C termine la partie.", False),
        ("Disques répartis sur B et C", {"B": [2], "C": [1]}, False, split_hint, False),
        ("4 disques, tous sur C", {"C": tower(4)}, True, HARDCODE_HINT, True),
        ("2 disques, tous sur B", {"B": tower(2)}, not strict,
         b_hint if strict else HARDCODE_HINT, True),
        ("4 disques, dont un resté sur A", {"A": [4], "C": tower(3)}, False, HARDCODE_HINT, True),
    ]
    out = []
    for label, spec, expected, hint, bonus in cases:
        c = _bool_case(fn, "is_game_over(poles)", (), label, spec, expected, hint, bonus,
                       current, ns_names)
        out.append(c)
        if c.get("timeout"):
            break
    return out


def check_is_move_valid(fn, current=None, ns_names=()):
    s1 = {"B": [3], "C": [4]}
    start = {"A": tower(3)}
    mixed = {"A": [5, 2], "B": [4]}
    width_hint = ("Compare la largeur des disques du sommet (upper_disk.width), "
                  "pas le nombre de disques.")
    cases = [
        ("Petit disque sur un plus grand", s1, "B", "C", True,
         "Poser un disque sur un disque plus grand que lui est autorisé."),
        ("Disque vers un poteau vide", s1, "B", "A", True,
         "On peut toujours poser un disque sur un poteau vide."),
        ("Depuis un poteau vide", s1, "A", "B", False,
         "Le poteau source est vide : il n'y a aucun disque à déplacer."),
        ("Grand disque sur un plus petit", s1, "C", "B", False,
         "Interdit de poser un disque sur un disque plus petit que lui."),
        ("Premier coup de la partie", start, "A", "B", True,
         "Au début, on peut déplacer le petit disque de A vers un poteau vide."),
        ("Deux poteaux vides", start, "B", "C", False,
         "Les deux poteaux sont vides : il n'y a rien à déplacer."),
        ("Poteau vide vers un poteau rempli", mixed, "C", "A", False,
         "Le poteau source est vide : il n'y a aucun disque à déplacer."),
        ("Petit sur grand, piles de hauteurs différentes", mixed, "A", "B", True, width_hint),
        ("Grand sur petit, piles de hauteurs différentes", mixed, "B", "A", False, width_hint),
    ]
    out = []
    for label, spec, src, dst, expected, hint in cases:
        call = f"is_move_valid(poles, '{src}', '{dst}')"
        c = _bool_case(fn, call, (src, dst), label, spec, expected, hint, False,
                       current, ns_names)
        out.append(c)
        if c.get("timeout"):
            break
    return out


# ── Simulation d'une partie complète (play / play_rec), sans fenêtre ─────────
def _legal(poles, src, dst):
    """Règles officielles (indépendantes du is_move_valid de l'élève)."""
    if poles[src].num_disks == 0:
        return False, f"le poteau {src} est vide, il n'y a aucun disque à déplacer"
    top_dst = poles[dst].upper_disk
    if top_dst is not None and top_dst.width <= poles[src].upper_disk.width:
        ws, wd = int(poles[src].upper_disk.width), int(top_dst.width)
        return False, (f"on ne peut pas poser le disque de taille {ws} sur le disque "
                       f"de taille {wd}, plus petit")
    return True, ""


def simulate(fn, func_name, n, strict, helpers, bonus=False, strict_hint="",
             current=None, ns_names=()):
    """Joue la partie comme le ferait la fenêtre pygame et décrit ce qui se passe."""
    win_poles = ("C",) if strict else ("B", "C")
    optimal = 2 ** n - 1
    parity = "nombre pair" if n % 2 == 0 else "nombre impair"
    poles = make_poles({"A": tower(n)})
    case = {
        "label": f"{n} disque{'s' if n > 1 else ''} ({parity})",
        "call": f"{func_name}({n}, poles)",
        "expected": f"tour complète sur {' ou '.join(win_poles)}",
        "bonus": bonus, "moves": [], "poles": dump(poles), "start": dump(poles),
    }
    is_valid = helpers.get("is_move_valid")
    is_over = helpers.get("is_game_over")

    visited_wrong = None          # (coup, poteau) où la tour est passée par B (version stricte)
    over_refused = None           # coup où la tour était finie mais is_game_over() a dit non

    def fail(hint, **extra):
        # La cause profonde passe en premier : la tour est arrivée sur le mauvais poteau.
        if visited_wrong:
            k, p = visited_wrong
            lead = (f"Ta tour est arrivée sur {p} au coup {k}, mais elle doit arriver sur C. "
                    + strict_hint.format(n=n, parity=parity))
            hint = lead.strip() + " (Ensuite : " + hint[0].lower() + hint[1:] + ")"
        if over_refused:
            hint += (f" Au coup {over_refused}, la tour était terminée mais ton is_game_over() "
                     f"a renvoyé False : le jeu a donc continué.")
        case.update(ok=False, hint=hint, poles=dump(poles), **extra)
        return case

    def plural(k, word="coup"):
        return f"{k} {word}{'s' if k > 1 else ''}"

    try:
        raw = call_student(fn, n, poles)
    except BaseException as e:                     # noqa: BLE001
        return _error_case(case, e, current, ns_names)
    if raw is None:
        if feedback.describe_function(fn)["print"]:
            return fail(f"{func_name}() affiche les coups avec print(), mais il faut les donner "
                        f"au jeu avec « yield » : écris « yield ('A', 'B') » au lieu de "
                        f"« print(('A', 'B')) ».", got="aucun coup")
        return fail(f"{func_name}() ne donne aucun coup. Utilise « yield ('A', 'B') » pour "
                    f"jouer un coup (et enlève le « pass »).", got="aucun coup")
    if isinstance(raw, tuple) and len(raw) == 2 and all(isinstance(x, str) for x in raw):
        return fail(f"{func_name}() utilise « return » : la fonction s'arrête alors dès le "
                    f"premier coup. Pour donner les coups un par un, écris « yield » à la "
                    f"place de « return ».", got=f"return {feedback.fmt_value(raw)}")
    try:
        moves_iter = iter(raw)
    except TypeError:
        return fail(f"{func_name}() doit utiliser « yield » pour donner ses coups un par un "
                    f"(elle a renvoyé {feedback.fmt_value(raw)}).", got=feedback.fmt_value(raw))

    max_moves = max(30, 4 * (optimal + 1))
    moves = case["moves"]

    while True:
        if len(moves) >= max_moves:
            return fail(f"Plus de {max_moves} coups sans gagner : ton bot tourne en rond "
                        f"(le minimum est {optimal} coups).",
                        got=f"pas fini après {plural(len(moves))}")
        try:
            with watchdog():
                mv = next(moves_iter)
        except StopIteration:
            hint = (f"{func_name}() s'est arrêtée après {plural(len(moves))}, "
                    f"mais la tour n'est pas terminée.")
            if func_name == "play" and len(moves) < optimal:
                hint += " Une boucle « while True: » permet de continuer jusqu'à la fin."
            return fail(hint, got=f"arrêt après {plural(len(moves))}")
        except BaseException as e:                 # noqa: BLE001
            _error_case(case, e, current, ns_names)
            case["poles"] = dump(poles)
            return case

        if (isinstance(mv, (tuple, list)) and len(mv) == 2
                and all(isinstance(x, (tuple, list)) for x in mv)):
            return fail(f"Un yield ne joue qu'un seul coup : écris un yield par coup, par "
                        f"exemple « yield ('A', 'B') » puis « yield ('A', 'C') ». "
                        f"Reçu : {feedback.fmt_value(mv)}.",
                        got=feedback.fmt_value(mv), bad_move=len(moves))
        try:
            src, dst = mv          # comme la fenêtre de jeu (« yield 'AB' » y fonctionne aussi)
        except (TypeError, ValueError):
            return fail(f"Chaque yield doit donner un coup avec 2 poteaux, comme "
                        f"« yield ('A', 'B') ». Reçu : {feedback.fmt_value(mv)}.",
                        got=feedback.fmt_value(mv), bad_move=len(moves))
        for p in (src, dst):
            if not isinstance(p, str) or p not in poles:
                extra = (f" Les noms sont en majuscules : '{p.upper()}'."
                         if isinstance(p, str) and p.upper() in poles else "")
                return fail(f"Coup n°{len(moves) + 1} : le poteau {feedback.fmt_value(p)} "
                            f"n'existe pas (seulement 'A', 'B' et 'C').{extra}",
                            got=f"{feedback.fmt_value(src)} → {feedback.fmt_value(dst)}",
                            bad_move=len(moves),
                            next_move=[feedback.fmt_value(src, 12), feedback.fmt_value(dst, 12)])

        legal, why = _legal(poles, src, dst)
        if not legal:
            return fail(f"Coup n°{len(moves) + 1} : {src} → {dst} est interdit : {why}.",
                        got=f"coup interdit ({src} → {dst})", bad_move=len(moves),
                        next_move=[src, dst])
        if is_valid is not None:
            try:
                accepted = call_student(is_valid, poles, src, dst)
            except BaseException as e:             # noqa: BLE001
                _error_case(case, e, current, ns_names)
                case["poles"] = dump(poles)
                return case
            if not accepted:
                return fail(f"Coup n°{len(moves) + 1} : {src} → {dst} respecte les règles, "
                            f"mais ton is_move_valid() (exercice 2) répond "
                            f"{feedback.fmt_value(accepted)} : le jeu afficherait "
                            f"« Mouvement impossible ». Corrige l'exercice 2.",
                            got=f"refusé par is_move_valid ({src} → {dst})",
                            bad_move=len(moves), next_move=[src, dst])

        poles[src].move_upper_disk(poles[dst])
        moves.append([src, dst])

        # Victoire ? (mêmes règles que la fenêtre de jeu)
        complete_on = next((p for p in ("B", "C") if poles[p].num_disks == n), None)
        over = None
        if is_over is not None:
            try:
                over = call_student(is_over, poles)
            except BaseException as e:             # noqa: BLE001
                _error_case(case, e, current, ns_names)
                case["poles"] = dump(poles)
                return case
        if complete_on in win_poles:
            if is_over is not None and not over:
                over_refused = over_refused or len(moves)
                continue
            k = len(moves)
            got = f"tour sur {complete_on} en {plural(k)}"
            if k > optimal:
                got += f" (le minimum est {optimal})"
            case.update(ok=True, got=got, poles=dump(poles))
            return case
        if complete_on and not visited_wrong:
            visited_wrong = (len(moves), complete_on)


# ── Point d'entrée utilisé par l'exécuteur ───────────────────────────────────
def run_check(spec, ns, stubs, current=None):
    """Lance la vérification décrite par `spec` (voir tp/exercises.py, clé "checks")."""
    names = [k for k in ns if not k.startswith("__")]
    kind = spec["kind"]
    if kind == "is_game_over":
        return check_is_game_over(ns["is_game_over"], spec.get("strict", False),
                                  current, names)
    if kind == "is_move_valid":
        return check_is_move_valid(ns["is_move_valid"], current, names)
    if kind == "play":
        func = spec["func"]
        helpers = {h: ns[h] for h in ("is_move_valid", "is_game_over")
                   if h in ns and h not in stubs and callable(ns[h])}
        main = spec.get("sizes", [3])
        bonus = [n for n in spec.get("bonus_sizes", [1, 2, 4, 5]) if n not in main]
        out = []
        for n in main + bonus:
            c = simulate(ns[func], func, n, spec.get("strict", False), helpers,
                         bonus=n not in main, strict_hint=spec.get("strict_hint", ""),
                         current=current, ns_names=names)
            out.append(c)
            if c.get("timeout"):
                break
        # Réussi avec 3 disques mais pas avec d'autres : souvent des coups écrits à la main.
        if all(c.get("ok") for c in out if not c.get("bonus")):
            sizes = ", ".join(str(n) for n in main)
            for c in out:
                if c.get("bonus") and not c.get("ok"):
                    c["hint"] = (f"Ça marche avec {sizes} disques, mais pas ici : ton "
                                 f"algorithme doit marcher quel que soit le nombre de disques "
                                 f"(évite d'écrire les coups à la main). " + c.get("hint", ""))
        return out
    raise ValueError(f"Vérification inconnue : {kind}")
