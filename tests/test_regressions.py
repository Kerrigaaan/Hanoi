"""Tests de non-régression : verrouillent les bugs corrigés.

Lancer :  python -m pytest tests/ -q
"""
import pytest

import tp.logic as L
from tp.exercises import EXERCISES


# ──────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────
def _capture_launch_script(codes, ex_id, monkeypatch):
    """Capture le script pygame généré sans lancer de sous-processus."""
    holder = []

    class _FakeFile:
        name = "/tmp/_hanoi_test.py"
        def write(self, d): holder.append(d)
        def __enter__(self): return self
        def __exit__(self, *a): pass

    monkeypatch.setattr(L.tempfile, "NamedTemporaryFile", lambda *a, **k: _FakeFile())
    monkeypatch.setattr(L.subprocess, "run", lambda *a, **k: type("R", (), {"returncode": 0})())
    monkeypatch.setattr(L.os, "unlink", lambda p: None)
    L.launch_pygame(codes, ex_id=ex_id)
    return "".join(holder)


IS_GAME_OVER_LENIENT = (
    'def is_game_over(poles):\n'
    '    t = poles["A"].num_disks + poles["B"].num_disks + poles["C"].num_disks\n'
    '    return poles["B"].num_disks == t or poles["C"].num_disks == t\n'
)
IS_GAME_OVER_STRICT = (
    'def is_game_over(poles):\n'
    '    t = poles["A"].num_disks + poles["B"].num_disks + poles["C"].num_disks\n'
    '    return poles["C"].num_disks == t\n'
)
IS_MOVE_VALID = 'def is_move_valid(poles, s, d):\n    return True\n'
PLAY = 'def play(num_disks, poles):\n    yield ("A", "C")\n'
# Vraie solution récursive : play_rec s'appelle elle-même.
PLAY_REC = (
    "def play_rec(num_disks, poles, start='A', middle='B', end='C'):\n"
    "    if num_disks == 0:\n"
    "        return\n"
    "    yield from play_rec(num_disks - 1, poles, start, end, middle)\n"
    "    yield (start, end)\n"
    "    yield from play_rec(num_disks - 1, poles, middle, start, end)\n"
)
# Solution itérative déguisée : aucun appel à play_rec → doit être refusée pour l'ex. 5.
PLAY_REC_ITERATIVE = (
    "def play_rec(num_disks, poles, start='A', middle='B', end='C'):\n"
    "    yield (start, end)\n"
)


# ──────────────────────────────────────────────────────────────────────────
# Bug : imports de l'élève perdus au lancement (NameError: name 'cycle' ...)
# ──────────────────────────────────────────────────────────────────────────
def test_extract_imports_preserved():
    code = "from itertools import cycle\n\ndef play(n, p):\n    yield next(cycle([1]))\n"
    imports = L._extract_imports(code)
    assert any("from itertools import cycle" in i for i in imports)


def test_launch_keeps_student_imports(monkeypatch):
    codes = {
        "ex1": IS_GAME_OVER_LENIENT, "ex2": IS_MOVE_VALID,
        "ex3": ("from itertools import cycle\n\n"
                "def play(num_disks, poles):\n"
                "    for s, d in cycle([('A','C')]):\n        yield (s, d)\n"),
    }
    script = _capture_launch_script(codes, "ex3", monkeypatch)
    assert "from itertools import cycle" in script


# ──────────────────────────────────────────────────────────────────────────
# Bug : exercice lancé avec ses propres fonctions encore vides
# ──────────────────────────────────────────────────────────────────────────
def test_starter_function_names():
    ex4 = next(e for e in EXERCISES if e["id"] == "ex4")
    assert set(L._starter_function_names(ex4["starter"])) == {"is_game_over", "play"}


def test_launch_refuses_empty_exercise():
    codes = {
        "ex1": IS_GAME_OVER_LENIENT, "ex2": IS_MOVE_VALID, "ex3": PLAY,
        "ex4": "def is_game_over(poles):\n    pass\n\ndef play(num_disks, poles):\n    pass\n",
    }
    ok, msg, game, _console = L.launch_pygame(codes, ex_id="ex4")
    assert ok is False and game is False
    assert "is_game_over" in msg and "play" in msg


# ──────────────────────────────────────────────────────────────────────────
# Bug : lancer l'exo 3 utilisait le is_game_over strict de l'exo 4
# ──────────────────────────────────────────────────────────────────────────
def test_ex3_launch_ignores_later_ex4(monkeypatch):
    codes = {"ex1": IS_GAME_OVER_LENIENT, "ex2": IS_MOVE_VALID, "ex3": PLAY,
             "ex4": IS_GAME_OVER_STRICT + "\n" + PLAY}
    script = _capture_launch_script(codes, "ex3", monkeypatch)
    body = script.split("def is_game_over")[1].split("def ")[0]
    assert " or " in body                   # version souple (B ou C) bien présente


def test_ex4_launch_uses_strict(monkeypatch):
    codes = {"ex1": IS_GAME_OVER_LENIENT, "ex2": IS_MOVE_VALID, "ex3": PLAY,
             "ex4": IS_GAME_OVER_STRICT + "\n" + PLAY}
    script = _capture_launch_script(codes, "ex4", monkeypatch)
    body = script.split("def is_game_over")[1].split("def ")[0]
    assert " or " not in body               # strict : pas de "B ou C", seulement C


# ──────────────────────────────────────────────────────────────────────────
# Bug : exo 5 utilisait play() au lieu de play_rec() ; victoire pas bornée à C
# ──────────────────────────────────────────────────────────────────────────
def test_ex5_uses_play_rec_and_win_pole(monkeypatch):
    codes = {"ex1": IS_GAME_OVER_STRICT, "ex2": IS_MOVE_VALID, "ex3": PLAY,
             "ex4": IS_GAME_OVER_STRICT + "\n" + PLAY, "ex5": PLAY_REC}
    script = _capture_launch_script(codes, "ex5", monkeypatch)
    assert "_generator = play_rec if EX_ID == 'ex5' else play" in script
    assert "win_pole=('C' if EX_ID in ('ex4', 'ex5') else None)" in script


# ──────────────────────────────────────────────────────────────────────────
# Bug : l'exo 5 acceptait une solution itérative (play_rec sans récursion)
# ──────────────────────────────────────────────────────────────────────────
def test_is_recursive_detection():
    assert L._is_recursive(PLAY_REC, "play_rec") is True
    assert L._is_recursive(PLAY_REC_ITERATIVE, "play_rec") is False


def test_ex5_refuses_iterative_play_rec():
    codes = {"ex1": IS_GAME_OVER_STRICT, "ex2": IS_MOVE_VALID, "ex3": PLAY,
             "ex4": IS_GAME_OVER_STRICT + "\n" + PLAY, "ex5": PLAY_REC_ITERATIVE}
    ok, msg, game, _console = L.launch_pygame(codes, ex_id="ex5")
    assert ok is False and game is False
    assert "récursive" in msg


def test_ex5_accepts_recursive_play_rec(monkeypatch):
    codes = {"ex1": IS_GAME_OVER_STRICT, "ex2": IS_MOVE_VALID, "ex3": PLAY,
             "ex4": IS_GAME_OVER_STRICT + "\n" + PLAY, "ex5": PLAY_REC}
    # Ne doit pas être refusé : le script de lancement est bien généré.
    script = _capture_launch_script(codes, "ex5", monkeypatch)
    assert "play_rec" in script


# ──────────────────────────────────────────────────────────────────────────
# Logique de victoire du jeu (sans fenêtre) — anti-triche et robustesse
# ──────────────────────────────────────────────────────────────────────────
def _make_scene(iv, go, play, win_pole):
    from engine.scene import HanoiScene
    return HanoiScene(iv, go, play, num_disks=3, win_pole=win_pole)


def _drive_scene(sc):
    """Joue tous les coups du générateur (sans rendu) et renvoie l'état final."""
    g = sc._reset_game()
    sc._anim = None
    guard = 0
    while g["state"] == "playing" and guard < 500:
        guard += 1
        sc._start_next_move(g)
        if g["state"] != "playing" or sc._anim is None:
            break
        while sc._anim is not None:
            if sc._advance_anim(1.0):
                sc._anim = None
                sc._check_win(g)
    return g


_IV_OK = (lambda p, s, d: p[s].num_disks > 0
          and (p[d].num_disks == 0 or p[d].upper_disk.width > p[s].upper_disk.width))


def test_ex3_rejects_always_true_is_game_over():
    # is_game_over toujours vrai + 8 coups légaux mais inutiles : ne doit PAS gagner,
    # car la tour n'est jamais réellement reconstruite sur B ou C.
    def pingpong(n, p):
        for _ in range(4):
            yield ("A", "B"); yield ("B", "A")
    g = _drive_scene(_make_scene(_IV_OK, lambda p: True, pingpong, None))
    assert g["state"] != "win"


def test_ex3_wins_when_tower_actually_rebuilt():
    # Solution correcte qui finit sur C : victoire acceptée en mode libre (win_pole=None).
    def solve(n, p):
        def rec(n, s, m, e):
            if n == 0: return
            yield from rec(n - 1, s, e, m); yield (s, e); yield from rec(n - 1, m, s, e)
        yield from rec(n, "A", "B", "C")
    g = _drive_scene(_make_scene(_IV_OK, lambda p: p["C"].num_disks == 3, solve, None))
    assert g["state"] == "win"


def test_illegal_move_is_handled_without_crash():
    # is_move_valid toujours vrai + coup illégal : message « mouvement impossible »,
    # pas de IllegalMoveError qui remonte.
    def play_illegal(n, p):
        yield ("A", "B"); yield ("A", "B")   # le 2e pose un gros disque sur un petit
    g = _drive_scene(_make_scene(lambda p, s, d: True, lambda p: False, play_illegal, None))
    assert g["state"] == "wrong move"


def test_student_is_game_over_exception_shows_error():
    def go_crash(p):
        return p["D"].num_disks == 3          # KeyError 'D'
    g = _drive_scene(_make_scene(_IV_OK, go_crash, lambda n, p: iter([("A", "C")]), None))
    assert g["state"] == "error" and "is_game_over" in g["error_msg"]


def test_student_is_move_valid_exception_shows_error():
    def iv_crash(p, s, d):
        return p["Z"].num_disks > 0           # KeyError 'Z'
    g = _drive_scene(_make_scene(iv_crash, lambda p: False, lambda n, p: iter([("A", "C")]), None))
    assert g["state"] == "error" and "is_move_valid" in g["error_msg"]


def test_student_play_exception_shows_error():
    def play_crash(n, p):
        yield ("A", "C")
        raise ValueError("boom")
    g = _drive_scene(_make_scene(_IV_OK, lambda p: False, play_crash, None))
    assert g["state"] == "error" and "play()" in g["error_msg"]


# ──────────────────────────────────────────────────────────────────────────
# Bug : l'assemblage du code cassait sur les fonctions imbriquées / classes,
# et perdait les constantes de niveau module de l'élève
# ──────────────────────────────────────────────────────────────────────────
def test_extract_functions_ignores_nested_and_methods():
    nested = ("def play(num_disks, poles):\n"
              "    def helper(s, d):\n"
              "        return (s, d)\n"
              "    yield helper('A', 'C')\n")
    method = ("def play(num_disks, poles):\n"
              "    class Aide:\n"
              "        def m(self):\n"
              "            return 1\n"
              "    yield ('A', 'C')\n")
    assert set(L._extract_functions(nested)) == {"play"}
    assert set(L._extract_functions(method)) == {"play"}


def test_launch_with_class_method_is_valid_python(monkeypatch):
    play = ("def play(num_disks, poles):\n"
            "    class Aide:\n"
            "        def m(self):\n"
            "            return 1\n"
            "    yield ('A', 'C')\n")
    codes = {"ex1": IS_GAME_OVER_LENIENT, "ex2": IS_MOVE_VALID, "ex3": play}
    script = _capture_launch_script(codes, "ex3", monkeypatch)
    compile(script, "<launch>", "exec")       # ne doit plus lever IndentationError


def test_launch_keeps_student_module_constants(monkeypatch):
    play = ("SEQUENCE = [('A', 'C')]\n"
            "def play(num_disks, poles):\n"
            "    for m in SEQUENCE:\n"
            "        yield m\n")
    assert L._extract_assignments(play)        # l'affectation est bien repérée
    codes = {"ex1": IS_GAME_OVER_LENIENT, "ex2": IS_MOVE_VALID, "ex3": play}
    script = _capture_launch_script(codes, "ex3", monkeypatch)
    assert "SEQUENCE = [('A', 'C')]" in script


# ──────────────────────────────────────────────────────────────────────────
# Vérification de syntaxe « en direct » de l'éditeur (façon VSCode)
# ──────────────────────────────────────────────────────────────────────────
def test_check_syntax_accepts_valid_code():
    assert L.check_syntax("def play(n, poles):\n    yield ('A', 'C')\n")["ok"] is True


def test_check_syntax_reports_missing_colon():
    r = L.check_syntax("def play(n, poles)\n    yield 1\n")
    assert r["ok"] is False and "deux-points" in r["error"]["msg"]


def test_check_syntax_flags_misspelled_keyword():
    r = L.check_syntax("def play(n, poles):\n    yeild ('A', 'C')\n")
    assert r["ok"] is False
    assert r["error"]["line"] == 2
    assert "yeild" in r["error"]["msg"] and "yield" in r["error"]["msg"]   # suggestion


def test_check_syntax_flags_unknown_name():
    r = L.check_syntax("def play(n, poles):\n    yield (m, 'C')\n")
    assert r["ok"] is False and "m" in r["error"]["msg"]


def test_check_syntax_allows_cross_exercise_functions():
    # play (ex.3) peut appeler is_move_valid (écrite en ex.2) sans être signalée.
    code = ("def play(n, poles):\n"
            "    if is_move_valid(poles, 'A', 'C'):\n"
            "        yield ('A', 'C')\n")
    assert L.check_syntax(code)["ok"] is True


def test_check_syntax_no_false_positive_on_imports_and_comprehensions():
    code = ("from itertools import cycle\n"
            "def play(n, poles):\n"
            "    coups = [(s, 'C') for s in ['A', 'B']]\n"
            "    for s, d in cycle(coups):\n"
            "        yield (s, d)\n")
    assert L.check_syntax(code)["ok"] is True


# ──────────────────────────────────────────────────────────────────────────
# Messages d'erreur clairs (un à la fois)
# ──────────────────────────────────────────────────────────────────────────
def test_syntax_error_message():
    r = L.run_test("ex1", {"ex1": "def is_game_over(poles)\n    return True\n"})
    assert r["ok"] is False and "criture" in r["message"]   # "erreur d'écriture ..."
    assert r["error"]["line"] == 1


def test_name_error_for_misnamed_function():
    r = L.run_test("ex1", {"ex1": "def is_gameover(poles):\n    return True\n"})
    assert r["ok"] is False and "is_game_over" in r["message"]
    assert "is_gameover" in r["message"]                     # montre ce que l'élève a écrit


# ──────────────────────────────────────────────────────────────────────────
# Test strict côté tests.py : tout sur B ne compte PAS comme fini
# ──────────────────────────────────────────────────────────────────────────
def test_strict_is_game_over_rejects_B():
    import tests as student_tests
    def main_ok(cases):
        return all(c["ok"] for c in cases if not c["bonus"])
    strict = lambda poles: poles["C"].num_disks == 3
    assert main_ok(student_tests.check_is_game_over(strict, strict=True))
    lenient = lambda poles: poles["B"].num_disks == 3 or poles["C"].num_disks == 3
    cases = student_tests.check_is_game_over(lenient, strict=True)
    assert not main_ok(cases)
    ko = next(c for c in cases if not c["ok"])
    assert "B" in ko["label"]


# ──────────────────────────────────────────────────────────────────────────
# Progression persistée par élève
# ──────────────────────────────────────────────────────────────────────────
def test_progress_persists(tmp_path, monkeypatch):
    import tp.progress as P
    monkeypatch.setattr(P, "PROGRESS_FILE", str(tmp_path / "p.json"))
    monkeypatch.setattr(P, "_data", None)
    P.set_unlocked("eleve1", "ex3_unlocked")
    assert P.get_state("eleve1")["ex3_unlocked"] is True
    monkeypatch.setattr(P, "_data", None)                       # simule un redémarrage
    assert P.get_state("eleve1")["ex3_unlocked"] is True
    assert P.get_state("eleve2")["ex3_unlocked"] is False



# ══════════════════════════════════════════════════════════════════════════
# Aide au code : bouton « Tester » (rapport par cas, erreurs expliquées, print)
# ══════════════════════════════════════════════════════════════════════════
IV_OK = ("def is_move_valid(poles, source, destination):\n"
         "    if poles[source].num_disks == 0:\n        return False\n"
         "    if poles[destination].num_disks == 0:\n        return True\n"
         "    return poles[destination].upper_disk.width > poles[source].upper_disk.width\n")
GO_LENIENT_ANY = ("def is_game_over(poles):\n"
                  "    t = poles['A'].num_disks + poles['B'].num_disks + poles['C'].num_disks\n"
                  "    return poles['B'].num_disks == t or poles['C'].num_disks == t\n")
GO_STRICT_ANY = ("def is_game_over(poles):\n"
                 "    t = poles['A'].num_disks + poles['B'].num_disks + poles['C'].num_disks\n"
                 "    return poles['C'].num_disks == t\n")
PLAY_ITER = ("def play(num_disks, poles):\n"
             "    paires = [('A', 'B'), ('A', 'C'), ('B', 'C')]\n"
             "    while True:\n"
             "        for x, y in paires:\n"
             "            if is_move_valid(poles, x, y):\n                yield (x, y)\n"
             "            else:\n                yield (y, x)\n")
PLAY_PARITY = PLAY_ITER.replace(
    "    paires = [('A', 'B'), ('A', 'C'), ('B', 'C')]\n",
    "    if num_disks % 2 == 0:\n        paires = [('A', 'B'), ('A', 'C'), ('B', 'C')]\n"
    "    else:\n        paires = [('A', 'C'), ('A', 'B'), ('B', 'C')]\n")


def test_print_checkmark_cannot_fake_success():
    # Avant : un simple print('✅') dans le code de l'élève suffisait à réussir.
    r = L.run_test("ex1", {"ex1": "def is_game_over(poles):\n    print('✅')\n    return False\n"})
    assert r["ok"] is False
    assert "✅" in r["console"]          # le print est montré… à part, dans la console


def test_student_prints_shown_in_console_not_in_message():
    code = GO_LENIENT_ANY.replace("    t =", "    print('debug', poles['A'].num_disks)\n    t =")
    r = L.run_test("ex1", {"ex1": code})
    assert r["ok"] is True
    assert "debug 3" in r["console"] and "debug" not in r["message"]


def test_report_lists_every_case():
    r = L.run_test("ex2", {"ex2": IV_OK})
    assert r["ok"] is True
    assert len(r["cases"]) >= 8 and all(c["ok"] for c in r["cases"])
    assert all("poles" in c and "call" in c for c in r["cases"])


def test_missing_return_is_explained():
    r = L.run_test("ex1", {"ex1": "def is_game_over(poles):\n    poles['A'].num_disks == 0\n"})
    assert r["ok"] is False
    assert any("return" in c.get("hint", "") for c in r["cases"])


def test_stub_is_reported_as_not_written():
    ex1 = next(e for e in EXERCISES if e["id"] == "ex1")
    r = L.run_test("ex1", {"ex1": ex1["starter"]})
    assert r["ok"] is False and "pass" in r["message"]


def test_syntax_error_line_is_relative_to_the_exercise():
    # Avant : le code de l'ex. 2 était collé devant celui de l'ex. 4 → mauvais n° de ligne.
    codes = {"ex1": GO_LENIENT_ANY, "ex2": IV_OK + "\n\n\n\n",
             "ex4": "def is_game_over(poles):\n    return True\n\ndef play(num_disks, poles)\n    pass\n"}
    r = L.run_test("ex4", codes)
    assert r["ok"] is False
    assert r["error"] == {"ex_id": "ex4", "line": 4, "msg": r["error"]["msg"]}
    assert "Ligne 4" in r["message"]


def test_broken_earlier_exercise_is_a_warning_not_a_blocker():
    codes = {"ex1": "def is_game_over(poles)\n    pass", "ex2": IV_OK}
    r = L.run_test("ex2", codes)
    assert r["ok"] is True
    assert r["warnings"] and "exercice 1" in r["warnings"][0]


def test_runtime_error_is_located_and_explained():
    code = ("def is_move_valid(poles, source, destination):\n"
            "    if poles[source].num_disks == 0:\n        return False\n"
            "    return poles[destination].upper_disk.width > poles[source].upper_disk.width\n")
    r = L.run_test("ex2", {"ex2": code})
    assert r["ok"] is False
    assert r["error"]["ex_id"] == "ex2" and r["error"]["line"] == 4
    assert "poteau vide" in r["error"]["msg"]


def test_pole_name_used_instead_of_pole_is_explained():
    r = L.run_test("ex2", {"ex2": "def is_move_valid(poles, source, destination):\n"
                                  "    return source.num_disks > 0\n"})
    assert "poles[source]" in r["error"]["msg"]


def test_hardcoded_three_disks_only_fails_bonus_cases():
    code = "def is_game_over(poles):\n    return poles['B'].num_disks == 3 or poles['C'].num_disks == 3\n"
    r = L.run_test("ex1", {"ex1": code})
    assert r["ok"] is True                                    # critère de réussite inchangé
    assert any(c["bonus"] and not c["ok"] for c in r["cases"])
    assert "bonus" in r["message"]


def test_play_can_be_tested_without_pygame():
    r = L.run_test("ex3", {"ex1": GO_LENIENT_ANY, "ex2": IV_OK, "ex3": PLAY_ITER})
    assert r["ok"] is True
    main = [c for c in r["cases"] if not c["bonus"]]
    assert main[0]["got"] == "tour sur B en 7 coups" and len(main[0]["moves"]) == 7


def test_play_illegal_move_is_shown():
    r = L.run_test("ex3", {"ex1": GO_LENIENT_ANY, "ex2": IV_OK,
                           "ex3": "def play(num_disks, poles):\n    yield ('A', 'B')\n    yield ('A', 'B')\n"})
    assert r["ok"] is False and "Coup n°2" in r["message"]
    case = r["cases"][0]
    assert case["next_move"] == ["A", "B"] and case["poles"]["B"] == [1]


def test_play_return_instead_of_yield_is_explained():
    r = L.run_test("ex3", {"ex1": GO_LENIENT_ANY, "ex2": IV_OK,
                           "ex3": "def play(num_disks, poles):\n    return ('A', 'B')\n"})
    assert r["ok"] is False and "yield" in r["message"]


def test_infinite_loop_is_stopped_quickly_with_its_line():
    import time
    t0 = time.time()
    r = L.run_test("ex3", {"ex1": GO_LENIENT_ANY, "ex2": IV_OK,
                           "ex3": "def play(num_disks, poles):\n    while True:\n        x = 1\n    yield ('A', 'B')\n"})
    assert time.time() - t0 < L.TEST_TIMEOUT
    assert r["ok"] is False and r["error"]["line"] == 2


def test_ex4_tells_when_tower_lands_on_B():
    # Le play() de l'ex. 3 recopié tel quel : la tour finit sur B avec 3 disques.
    codes = {"ex1": GO_LENIENT_ANY, "ex2": IV_OK, "ex3": PLAY_ITER,
             "ex4": GO_STRICT_ANY + "\n" + PLAY_ITER}
    r = L.run_test("ex4", codes)
    assert r["ok"] is False
    ko = next(c for c in r["cases"] if not c["ok"] and not c["bonus"])
    assert "arrivée sur B" in ko["hint"] and "parité" in ko["hint"]


def test_ex4_correct_solution_passes():
    codes = {"ex1": GO_LENIENT_ANY, "ex2": IV_OK, "ex3": PLAY_ITER,
             "ex4": GO_STRICT_ANY + "\n" + PLAY_PARITY}
    r = L.run_test("ex4", codes)
    assert r["ok"] is True and all(c["ok"] for c in r["cases"])


def test_ex5_test_refuses_iterative_and_explains_missing_base_case():
    base = {"ex1": GO_LENIENT_ANY, "ex2": IV_OK, "ex4": GO_STRICT_ANY}
    r = L.run_test("ex5", dict(base, ex5=PLAY_REC_ITERATIVE))
    assert r["ok"] is False and "récursive" in r["message"]
    no_base = PLAY_REC.replace("    if num_disks == 0:\n        return\n", "")
    r = L.run_test("ex5", dict(base, ex5=no_base))
    assert r["ok"] is False and "cas de base" in r["message"]
    r = L.run_test("ex5", dict(base, ex5=PLAY_REC))
    assert r["ok"] is True


def test_input_does_not_block_the_test():
    r = L.run_test("ex1", {"ex1": "def is_game_over(poles):\n    input('?')\n    return True\n"})
    assert r["ok"] is False and "input()" in r["error"]["msg"]


def test_check_syntax_accepts_names_provided_by_the_tp():
    # La page d'accueil annonce Dict, Iterator, Tuple, Pole, Disk comme disponibles.
    code = "def is_move_valid(poles: Dict[str, Pole], source, destination) -> bool:\n    return True\n"
    assert L.check_syntax(code)["ok"] is True


def test_launch_script_provides_pole_and_caps_prints(monkeypatch):
    codes = {"ex1": IS_GAME_OVER_LENIENT, "ex2": IS_MOVE_VALID, "ex3": PLAY}
    script = _capture_launch_script(codes, "ex3", monkeypatch)
    assert "from engine import Pole, Disk" in script
    assert "sys.stdout = _CappedOut(sys.stdout)" in script
    compile(script, "<launch>", "exec")


def test_launch_returns_student_prints(monkeypatch):
    class _FakeFile:
        name = "/tmp/_hanoi_test.py"
        def write(self, d): pass
        def __enter__(self): return self
        def __exit__(self, *a): pass
    monkeypatch.setattr(L.tempfile, "NamedTemporaryFile", lambda *a, **k: _FakeFile())
    monkeypatch.setattr(L.subprocess, "run",
                        lambda *a, **k: type("R", (), {"returncode": 0, "stdout": "coucou\n"})())
    monkeypatch.setattr(L.os, "unlink", lambda p: None)
    ok, msg, game, console = L.launch_pygame(
        {"ex1": IS_GAME_OVER_LENIENT, "ex2": IS_MOVE_VALID, "ex3": PLAY}, ex_id="ex3")
    assert ok and game and console == "coucou\n"


def test_progress_remembers_passed_tests(tmp_path, monkeypatch):
    import tp.progress as P
    monkeypatch.setattr(P, "PROGRESS_FILE", str(tmp_path / "p.json"))
    monkeypatch.setattr(P, "_data", None)
    P.set_unlocked("eleve1", "ex1_passed")
    monkeypatch.setattr(P, "_data", None)                       # simule un redémarrage
    st = P.get_state("eleve1")
    assert st["ex1_passed"] is True and st["ex2_passed"] is False
    P.set_unlocked("eleve1", "n_importe_quoi")                  # clé inconnue : ignorée
    assert "n_importe_quoi" not in P.get_state("eleve1")


def test_feedback_messages():
    from tp import feedback as F
    assert "MAJUSCULES" in F._explain_message(KeyError("a"))
    assert "guillemets" in F._explain_message(NameError("name 'A' is not defined"))
    assert "exercice 2" in F._explain_message(NameError("name 'is_move_valid' is not defined"))
    msg = F._explain_message(TypeError("'>' not supported between instances of 'Disk' and 'Disk'"))
    assert ".width" in msg


def test_check_syntax_explains_unquoted_pole_name():
    r = L.check_syntax("def f(poles):\n    return poles[A].num_disks\n")
    assert r["ok"] is False and "'A'" in r["error"]["msg"] and r["error"]["line"] == 2


# ══════════════════════════════════════════════════════════════════════════
# Relecture « élève très jeune » : erreurs de débutant bien expliquées
# ══════════════════════════════════════════════════════════════════════════
@pytest.mark.parametrize("line, expected", [
    ("    Return True", "« return »"),
    ("    If poles['A'].num_disks == 0:", "« if »"),
    ("    si poles['A'].num_disks == 0:", "« if »"),
    ("    retourne Vrai", "« return »"),
    ("    return poles['B'].num_disks == 3 ou poles['C'].num_disks == 3", "« or »"),
    ("    return poles[‘A’].num_disks == 0", "guillemet"),
])
def test_beginner_syntax_mistakes_are_named(line, expected):
    r = L.check_syntax("def is_game_over(poles):\n" + line + "\n")
    assert r["ok"] is False and expected in r["error"]["msg"] and r["error"]["line"] == 2


def test_else_if_suggests_elif():
    code = ("def is_game_over(poles):\n    if poles['A'].num_disks == 0:\n        return True\n"
            "    else if poles['B'].num_disks == 0:\n        return False\n")
    assert "elif" in L.check_syntax(code)["error"]["msg"]


def test_deleted_def_line_and_empty_body_are_explained():
    assert "Code de départ" in L.check_syntax("    return True\n")["error"]["msg"]
    r = L.check_syntax("def is_game_over(poles):\n    # Écrire votre code en dessous de ce commentaire.\n")
    assert "vide" in r["error"]["msg"]


def test_live_checker_flags_code_outside_the_function():
    r = L.check_syntax("def is_game_over(poles):\n    pass\nx = poles['A'].num_disks\n")
    assert r["ok"] is False and r["error"]["line"] == 3 and "4 espaces" in r["error"]["msg"]
    r = L.check_syntax("def is_game_over(poles):\n    pass\nreturn True\n")
    assert r["ok"] is False and "en dehors de la fonction" in r["error"]["msg"]


def test_wrong_case_and_french_names_at_runtime():
    r = L.run_test("ex1", {"ex1": "def is_game_over(poles):\n    return TRUE\n"})
    assert "« True »" in r["error"]["msg"]
    assert "« True »" in L.check_syntax("def f(poles):\n    return Vrai\n")["error"]["msg"]


@pytest.mark.parametrize("body, expected", [
    ("    return 'True'\n", "enlève les guillemets"),
    ("    print(poles['C'].num_disks == 3)\n", "remplace « print(...) »"),
    ("    yield poles['C'].num_disks == 3\n", "« return »"),
    ("    return poles.A.num_disks == 0\n", "poles['A']"),
    ("    return poles('A').num_disks == 0\n", "crochets"),
])
def test_wrong_return_values_are_explained(body, expected):
    r = L.run_test("ex1", {"ex1": "def is_game_over(poles):\n" + body})
    assert r["ok"] is False
    assert any(expected in c.get("hint", "") for c in r["cases"]), r["cases"][0].get("hint")


def test_stub_with_code_in_comment_or_not_indented():
    r = L.run_test("ex1", {"ex1": "def is_game_over(poles):\n    # Écrire votre code en dessous de ce "
                                  "commentaire. return poles['C'].num_disks == 3\n    pass\n"})
    assert "commentaire" in r["message"]
    r = L.run_test("ex1", {"ex1": "def is_game_over(poles):\n    pass\nx = 1\n"})
    assert "pas décalé" in r["message"] and r["error"]["line"] == 3


def test_def_line_with_wrong_parameters():
    r = L.run_test("ex2", {"ex2": "def is_move_valid(poles, source):\n    return True\n"})
    assert r["ok"] is False and "def is_move_valid(poles, source, destination):" in r["message"]
    # play_rec sans valeurs par défaut : le jeu l'appelle avec 2 valeurs seulement
    no_defaults = PLAY_REC.replace("start='A', middle='B', end='C'", "start, middle, end")
    r = L.run_test("ex5", {"ex1": GO_LENIENT_ANY, "ex2": IV_OK, "ex4": GO_STRICT_ANY, "ex5": no_defaults})
    assert r["ok"] is False and "start='A'" in r["message"]


def test_module_level_use_of_a_parameter():
    r = L.run_test("ex1", {"ex1": GO_LENIENT_ANY + "print(poles)\n"})
    assert "n'existe qu'à l'intérieur de la fonction" in r["message"]


def test_play_weird_yields_never_crash_the_tester():
    base = {"ex1": GO_LENIENT_ANY, "ex2": IV_OK}
    r = L.run_test("ex3", dict(base, ex3="def play(num_disks, poles):\n    yield (['A'], 'B')\n"))
    assert "Erreur inattendue" not in r["message"]
    r = L.run_test("ex3", dict(base, ex3="def play(num_disks, poles):\n    yield ('A', 'B'), ('A', 'C')\n"))
    assert "un seul coup" in r["message"]
    r = L.run_test("ex3", dict(base, ex3="def play(num_disks, poles):\n    print(('A', 'B'))\n"))
    assert "print()" in r["message"] and "yield" in r["message"]
    # « yield 'AB' » fonctionne dans la fenêtre de jeu : le test l'accepte aussi
    r = L.run_test("ex3", dict(base, ex3="def play(num_disks, poles):\n    yield 'AB'\n    yield 'AC'\n"))
    assert r["cases"][0]["moves"] == [["A", "B"], ["A", "C"]]


def test_error_message_never_capitalises_a_function_name():
    from tp import feedback as F
    try:
        (lambda: None)(1)
    except TypeError as e:
        e.args = ("is_game_over() takes 0 positional arguments but 1 was given",)
        assert F.explain_exception(e)["msg"].startswith("is_game_over()")


# ── Option : cas bonus bloquants ──────────────────────────────────────────
def test_bonus_cases_can_be_made_blocking(monkeypatch):
    hard3 = "def is_game_over(poles):\n    return poles['B'].num_disks == 3 or poles['C'].num_disks == 3\n"
    assert L.run_test("ex1", {"ex1": hard3})["ok"] is True
    monkeypatch.setenv("HANOI_BONUS_BLOQUANTS", "1")
    r = L.run_test("ex1", {"ex1": hard3})
    assert r["ok"] is False and not any(c["bonus"] for c in r["cases"])
    monkeypatch.setenv("HANOI_BONUS_BLOQUANTS", "0")
    ex1 = next(e for e in EXERCISES if e["id"] == "ex1")
    monkeypatch.setitem(ex1, "bonus_bloquants", True)
    assert L.run_test("ex1", {"ex1": hard3})["ok"] is True              # la variable d'env. prime
    monkeypatch.delenv("HANOI_BONUS_BLOQUANTS")
    assert L.run_test("ex1", {"ex1": hard3})["ok"] is False             # puis la clé de l'exercice


# ── Lancement du jeu ──────────────────────────────────────────────────────
def test_launch_refuses_broken_or_missing_exercises():
    ok, msg, game, _ = L.launch_pygame({"ex1": IS_GAME_OVER_LENIENT, "ex2": "def f(\n", "ex3": PLAY}, ex_id="ex3")
    assert ok is False and "exercice 2" in msg
    ex1 = next(e for e in EXERCISES if e["id"] == "ex1")
    ok, msg, game, _ = L.launch_pygame({"ex1": ex1["starter"], "ex2": IS_MOVE_VALID, "ex3": PLAY}, ex_id="ex3")
    assert ok is False and "is_game_over()" in msg


def test_launch_script_has_a_watchdog_and_french_errors(monkeypatch):
    script = _capture_launch_script({"ex1": IS_GAME_OVER_LENIENT, "ex2": IS_MOVE_VALID, "ex3": PLAY},
                                    "ex3", monkeypatch)
    assert "move_generator=_limite_gen(_generator)" in script
    assert "HanoiScene._set_error = _set_error_fr" in script
    compile(script, "<launch>", "exec")


# ── Progression : fichier abîmé ───────────────────────────────────────────
def test_corrupted_progress_file_is_kept_aside(tmp_path, monkeypatch):
    import tp.progress as P
    f = tmp_path / "p.json"
    f.write_text("{pas du json", encoding="utf-8")
    monkeypatch.setattr(P, "PROGRESS_FILE", str(f))
    monkeypatch.setattr(P, "_data", None)
    assert P.get_state("eleve")["ex1_passed"] is False
    assert any(x.name.startswith("p.json.abime-") for x in tmp_path.iterdir())


# ── Serveur : requêtes abîmées ; le bac à sable a été retiré ──────────────
def test_server_survives_bad_requests():
    import json, threading, urllib.request, urllib.error
    from tp.server import ThreadingHTTPServer, Handler
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        url = f"http://127.0.0.1:{srv.server_port}"
        def post(path, body):
            req = urllib.request.Request(url + path, data=body, method="POST")
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.loads(r.read())
        assert post("/api/test", b"pas du json")["ok"] is False
        assert post("/api/test", b"[1, 2]")["ok"] is False
        try:
            post("/api/sandbox", b"{}")
            assert False, "/api/sandbox ne devrait plus exister"
        except urllib.error.HTTPError as e:
            assert e.code == 404
        page = urllib.request.urlopen(url + "/tp", timeout=10).read().decode()
        assert '"sandbox"' not in page and "sb-board" not in page
    finally:
        srv.shutdown()


# ── Thème : polices embarquées servies en local (le TP marche sans Internet) ──
def test_server_serves_embedded_fonts_safely():
    import threading, urllib.request, urllib.error
    from tp.server import ThreadingHTTPServer, Handler
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        url = f"http://127.0.0.1:{srv.server_port}"
        with urllib.request.urlopen(url + "/static/fonts/fraunces.woff2", timeout=10) as r:
            assert r.headers["Content-Type"] == "font/woff2" and len(r.read()) > 10000
        with urllib.request.urlopen(url + "/static/style-theme.css", timeout=10) as r:
            assert b"@font-face" in r.read()
        for bad in ("/static/fonts/../../tp/server.py", "/static/../tp/server.py", "/static/autre/x.css"):
            try:
                urllib.request.urlopen(url + bad, timeout=10)
                assert False, bad
            except urllib.error.HTTPError as e:
                assert e.code == 404
    finally:
        srv.shutdown()


# ── Chaque CSS/JS de la page existe, est servi, et figure dans setup.sh ──
def test_page_assets_exist_and_are_installed():
    import re, threading, urllib.request
    from pathlib import Path
    from tp.server import ThreadingHTTPServer, Handler
    root = Path(__file__).resolve().parent.parent
    html = (root / "tp/pages/templates/tp_page.html").read_text(encoding="utf-8")
    setup = (root / "setup.sh").read_text(encoding="utf-8")
    assets = sorted(set(re.findall(r'/static/([\w./-]+\.(?:css|js))', html)))
    assert "style-spectacle.css" in assets and "spectacle.js" in assets and "decor.js" in assets
    assert 'id="heroStage"' in html and 'id="feteStage"' in html      # les deux scènes peintes par decor.js
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        for a in assets:
            assert (root / "static" / a).is_file(), a
            assert f'"static/{a}"' in setup, f"{a} manque dans FILES de setup.sh"
            with urllib.request.urlopen(f"http://127.0.0.1:{srv.server_port}/static/{a}", timeout=10) as r:
                assert r.status == 200 and len(r.read()) > 0, a
    finally:
        srv.shutdown()


# ──────────────────────────────────────────────────────────────────────────
# Fenêtre de jeu (pygame) : explications, paramètres de lancement, rendu
# ──────────────────────────────────────────────────────────────────────────
def test_wrong_move_is_explained_with_disk_numbers():
    # Le validateur de l'élève accepte un gros disque sur un petit : le moteur refuse,
    # et la fenêtre explique pourquoi (numéros des disques, du plus petit au plus grand).
    def play(n, poles):
        yield ("A", "B")
        yield ("A", "B")
    sc = _make_scene(lambda p, s, d: True, lambda p: False, play, None)
    g = _drive_scene(sc)
    assert g["state"] == "wrong move"
    assert "disque n°2" in g["fail_msg"] and "disque n°1" in g["fail_msg"]
    assert "is_move_valid()" in g["fail_msg"]


def test_refused_legal_move_points_to_is_move_valid():
    def play(n, poles):
        yield ("A", "C")
    sc = _make_scene(lambda p, s, d: False, lambda p: False, play, None)
    g = _drive_scene(sc)
    assert g["state"] == "wrong move" and "respecte pourtant les règles" in g["fail_msg"]


def test_finished_tower_but_is_game_over_never_true_is_explained():
    def play(n, poles, a="A", b="B", c="C"):
        if n == 0:
            return
        yield from play(n - 1, poles, a, c, b)
        yield (a, c)
        yield from play(n - 1, poles, b, a, c)
    sc = _make_scene(_IV_OK, lambda p: False, play, "C")
    g = _drive_scene(sc)
    sc._start_next_move(g)                    # le générateur est épuisé
    assert g["state"] == "wrong move" and "is_game_over()" in g["fail_msg"]


def test_auto_play_speed_keeps_animation_short():
    from engine.scene import SPEEDS, ANIM_DURATION
    sc = _make_scene(_IV_OK, lambda p: False, lambda n, p: iter([("A", "C")]), None)
    g = sc._reset_game()
    sc._anim_dur = min(ANIM_DURATION, 0.8 / SPEEDS[-1])
    sc._start_next_move(g)
    assert sc._anim["dur"] < 0.1
    assert sc._advance_anim(0.1) is True      # un coup très rapide se termine en une image


def test_launch_passes_label_and_sound_without_zerg_image(monkeypatch):
    codes = {"ex1": IS_GAME_OVER_STRICT, "ex2": IS_MOVE_VALID, "ex3": PLAY,
             "ex4": IS_GAME_OVER_STRICT + "\n" + PLAY}
    import tp.logic as logic
    captured = {}

    class _Res:
        returncode, stdout = 0, ""

    def fake_run(cmd, **kw):
        captured["script"] = open(cmd[1], encoding="utf-8").read()
        return _Res()
    monkeypatch.setattr(logic.subprocess, "run", fake_run)
    logic.launch_pygame(codes, ex_id="ex4", sound=True)
    script = captured["script"]
    compile(script, "lancement.py", "exec")
    assert "LABEL = 'Exercice 4 · " in script and "SOUND_ON = True" in script
    assert "label=LABEL" in script and "sound=SOUND_ON" in script
    assert "ZERG" not in script and len(script) < 60000


def test_game_fonts_are_installed():
    from pathlib import Path
    root = Path(__file__).resolve().parent.parent
    setup = (root / "setup.sh").read_text(encoding="utf-8")
    for f in ("fraunces-titre.ttf", "atkinson-400.ttf", "atkinson-700.ttf", "jetbrains-mono.ttf"):
        assert (root / "assets/fonts" / f).is_file(), f
        assert f'"assets/fonts/{f}"' in setup, f
    for f in ("engine/theme.py", "engine/sound.py"):
        assert f'"{f}"' in setup, f


def test_game_window_draws_every_state_offscreen():
    # Rendu sans écran (pilote « dummy ») de chaque état : partie, coup en vol,
    # victoire, mouvement impossible, erreur — sans planter.
    import os
    os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
    os.environ.setdefault("SDL_AUDIODRIVER", "dummy")
    import pygame
    from engine.scene import HanoiScene
    from engine import theme

    def play(n, poles):
        yield ("A", "C")
        yield ("A", "B")
        yield ("A", "B")
    pygame.init()
    try:
        screen = pygame.display.set_mode((960, 600))
        sc = HanoiScene(_IV_OK, lambda p: False, play, num_disks=3, win_pole="C",
                        label="Exercice 3 · Le bot")
        sc._time = 0.0
        g = sc._reset_game()
        sc._draw_frame(screen, g)
        sc._start_next_move(g)
        sc._advance_anim(0.15)
        sc._draw_frame(screen, g)              # disque en vol, tiges éclairées
        sc._advance_anim(1.0)
        sc._anim = None
        sc._start_next_move(g)
        sc._advance_anim(1.0)
        sc._anim = None
        sc._start_next_move(g)                 # gros disque sur petit : refusé
        assert g["state"] == "wrong move"
        sc._draw_frame(screen, g)
        g["state"], sc._win_t = "win", 1.0
        sc._draw_frame(screen, g)
        g["state"], g["error_msg"] = "error", "Ta fonction play() a provoqué une erreur : KeyError — 'D'"
        sc._draw_frame(screen, g)
        assert theme.font("titre", 20).size("Tours de Hanoï")[0] > 0
    finally:
        pygame.quit()
    # après pygame.quit(), les polices sont oubliées (la fenêtre suivante recharge les siennes)
    assert not theme._FONTS
