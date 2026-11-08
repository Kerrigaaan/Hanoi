# Exécuteur isolé d'un test d'exercice.
# Lancé dans un SOUS-PROCESS par tp.logic.run_test, ce qui permet :
#   • d'imposer un timeout (une boucle infinie de l'élève ne gèle plus le serveur) ;
#   • de confiner le code de l'élève hors du process serveur.
#
# Usage :  python tp/_test_subprocess.py <payload.json>
# Le payload contient : base_dir, ex_id, sources ([[ex_id, code], …] dans l'ordre),
# nums, required, checks, must_recurse.
# Le résultat est écrit sur stdout, préfixé par le marqueur __RESULT__ (JSON) :
#   {ok, message, cases, warnings, error: {ex_id, line, msg} | None, console}
import os

# pygame imprime un bandeau de bienvenue sur stdout dès son import (déclenché par
# « from engine import ... »). On le masque AVANT tout import susceptible de le charger.
os.environ.setdefault("PYGAME_HIDE_SUPPORT_PROMPT", "hide")

import sys
import json
import difflib
import inspect
import contextlib
import traceback

RESULT_MARKER = "__RESULT__"


def _fail(info, warnings=()):
    """Erreur bloquante (syntaxe, fonction manquante…) : pas de liste de cas."""
    return {"ok": False, "message": "❌ " + info["msg"], "cases": [],
            "warnings": list(warnings),
            "error": {"ex_id": info.get("ex_id"), "line": info.get("line"),
                      "msg": info["msg"]} if info.get("line") else None}


def _summary(cases, warnings):
    main = [c for c in cases if not c.get("bonus")]
    bonus_ko = [c for c in cases if c.get("bonus") and not c.get("ok")]
    ok = bool(main) and all(c.get("ok") for c in main)
    first_ko = next((c for c in main if not c.get("ok")), None)
    if ok:
        msg = "✅ Tous les tests sont passés !"
        if bonus_ko:
            msg += (f" ⚠ {len(bonus_ko)} cas bonus à améliorer "
                    f"(pour aller plus loin, voir ci-dessous).")
    elif len(main) == 1:
        msg = "❌ " + (first_ko.get("hint") or "Le test n'est pas réussi.")
    else:
        n_ok = sum(1 for c in main if c.get("ok"))
        msg = (f"❌ {n_ok} cas réussi{'s' if n_ok > 1 else ''} sur {len(main)}. "
               f"Regarde le premier cas en rouge ci-dessous.")
    error = None
    if not ok and first_ko and first_ko.get("error"):
        error = dict(first_ko["error"], msg=first_ko.get("hint", ""))
    return {"ok": ok, "message": msg, "cases": cases, "warnings": warnings, "error": error}


def run(payload):
    from typing import Dict, Iterator, Tuple
    from engine import Pole, Disk
    from tp import feedback
    import tests as checks

    current = payload["ex_id"]
    feedback.EX_NUMS.update(payload.get("nums", {}))
    sources = [(eid, code or "") for eid, code in payload["sources"]]
    for eid, code in sources:
        feedback.SOURCES[eid] = code
    own_code = dict(sources).get(current, "")
    warnings = []

    def num(eid):
        return feedback.EX_NUMS.get(eid, eid)

    # 1. Compilation de chaque exercice séparément : les numéros de ligne restent
    #    ceux de l'éditeur de l'élève (fichier virtuel <ex3>, <ex4>…).
    compiled = []
    for eid, code in sources:
        if not code.strip():
            continue
        try:
            compiled.append((eid, code, compile(code, f"<{eid}>", "exec")))
        except SyntaxError as e:
            info = feedback.explain_syntax(e, eid, current)
            if eid == current:
                return _fail(info)
            warnings.append(f"⚠ L'exercice {num(eid)} contient une erreur d'écriture "
                            f"(ligne {e.lineno}) : il est ignoré pendant ce test.")

    # 2. Les fonctions demandées par l'exercice sont-elles écrites (et bien nommées) ?
    own = feedback.top_level_functions(own_code)
    for name in payload.get("required", []):
        node = own.get(name)
        if node is None:
            close = difflib.get_close_matches(name, list(own), n=1, cutoff=0.6)
            if close:
                return _fail({"msg": f"Je ne trouve pas de fonction « {name}() ». Tu as écrit "
                                     f"« {close[0]}() » : le nom doit être exactement "
                                     f"« {name} ».",
                              "ex_id": current, "line": own[close[0]].lineno}, warnings)
            return _fail({"msg": f"Je ne trouve pas de fonction « {name}() » dans ton code. "
                                 f"As-tu modifié ou supprimé la ligne « def {name}(...) » ? "
                                 f"Le bouton « ↺ Code de départ » permet de la retrouver."},
                         warnings)
        if feedback.is_stub(node):
            info = feedback.explain_stub(name, node, own_code)
            return _fail(dict(info, ex_id=current), warnings)

    must = payload.get("must_recurse")
    if must and not feedback.is_recursive(own_code, must):
        return _fail({"msg": f"Cet exercice doit être résolu de façon récursive : {must}() "
                             f"doit s'appeler elle-même, avec « yield from {must}(...) ».",
                      "ex_id": current, "line": own[must].lineno}, warnings)

    # 3. Exécution, exercice par exercice. Une fonction laissée vide (« pass ») ne
    #    remplace pas la version écrite dans un exercice précédent (comme au lancement).
    ns = {"__name__": "__eleve__", "Pole": Pole, "Disk": Disk,
          "Dict": Dict, "Iterator": Iterator, "Tuple": Tuple}
    stubs = set()
    for eid, code, co in compiled:
        before = dict(ns)
        try:
            with checks.watchdog():
                exec(co, ns)
        except BaseException as e:                 # noqa: BLE001 — on explique tout
            if isinstance(e, SystemExit):
                info = {"msg": "N'utilise pas exit() / sys.exit() dans ton code.",
                        "ex_id": eid, "line": None}
            else:
                info = feedback.explain_exception(e, current, list(ns))
            if eid == current:
                return _fail(info, warnings)
            warnings.append(f"⚠ L'exercice {num(eid)} provoque une erreur : "
                            f"{info['msg']} Il est ignoré pendant ce test.")
            continue
        for name, node in feedback.top_level_functions(code).items():
            if feedback.is_stub(node):
                if name in before:
                    ns[name] = before[name]
                else:
                    stubs.add(name)
            else:
                stubs.discard(name)

    # 4. La ligne « def » a-t-elle les paramètres avec lesquels le jeu appelle la fonction ?
    for name in payload.get("required", []):
        k = feedback.GAME_ARITY.get(name)
        if k is None or not callable(ns.get(name)):
            continue
        try:
            inspect.signature(ns[name]).bind(*range(k))
        except TypeError:
            starter = payload.get("starter_defs", {}).get(name, f"def {name}(...):")
            return _fail({"msg": f"La ligne « def {name}(...) » n'a pas les bons paramètres : le "
                                 f"jeu appelle ta fonction avec {k} valeur{'s' if k > 1 else ''}, "
                                 f"comme {feedback.GAME_CALLS[name]}. Garde la première ligne du "
                                 f"code de départ : « {starter} ».",
                          "ex_id": current, "line": own[name].lineno}, warnings)
        except ValueError:
            pass

    # 5. Les vérifications de l'exercice.
    cases = []
    for spec in payload.get("checks", []):
        cases += checks.run_check(spec, ns, stubs, current)
    if payload.get("bonus_blocking"):
        # Option enseignant : les cas « pour aller plus loin » deviennent obligatoires.
        for c in cases:
            c["bonus"] = False
    return _summary(cases, warnings)


def main():
    with open(sys.argv[1], encoding="utf-8") as f:
        payload = json.load(f)

    # Le code de tests (import tests) et le moteur (from engine import ...) vivent à
    # la racine du projet.
    sys.path.insert(0, payload["base_dir"])
    from tp.feedback import CappedWriter

    real_stdout = sys.stdout
    console = CappedWriter()          # les print() de l'élève, affichés à part
    try:
        with contextlib.redirect_stdout(console):
            result = run(payload)
    except BaseException:                          # noqa: BLE001 — filet de sécurité
        lines = traceback.format_exc().strip().splitlines()
        result = {"ok": False, "cases": [], "warnings": [], "error": None,
                  "message": "❌ Erreur inattendue pendant le test : " + (lines[-1] if lines else "?")}
    result["console"] = console.getvalue()
    real_stdout.write(RESULT_MARKER + json.dumps(result, ensure_ascii=False))
    real_stdout.flush()


if __name__ == "__main__":
    main()
