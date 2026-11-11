# Progression des élèves, persistée dans un fichier JSON (survit aux redémarrages).
# Un "élève" = un identifiant de navigateur (cookie hanoi_sid). Chaque élève a son profil.
import json
import os
import threading
import time

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROGRESS_FILE = os.path.join(BASE_DIR, "progress.json")

# exN_passed   : le bouton « Tester » a réussi pour l'exercice N
# exN_unlocked : le jeu lancé depuis l'exercice N a été gagné (débloque le suivant)
_DEFAULT = {
    "ex1_passed": False, "ex2_passed": False, "ex3_passed": False,
    "ex4_passed": False, "ex5_passed": False,
    "ex3_unlocked": False, "ex4_unlocked": False, "ex5_unlocked": False,
}
_lock = threading.Lock()
_data = None   # { sid: {clé: bool, …} }  (clés : voir _DEFAULT)


def _load():
    global _data
    if _data is None:
        try:
            with open(PROGRESS_FILE, encoding="utf-8") as f:
                _data = json.load(f)
            if not isinstance(_data, dict):
                raise ValueError("format inattendu")
        except FileNotFoundError:
            _data = {}
        except Exception:
            # Fichier abîmé (coupure pendant une écriture…) : on le met de côté au lieu
            # de l'écraser, pour que l'enseignant puisse récupérer la progression.
            try:
                os.replace(PROGRESS_FILE, PROGRESS_FILE + f".abime-{int(time.time())}")
            except Exception:
                pass
            _data = {}
    return _data


def _save():
    # Écriture atomique : fichier temporaire puis renommage. Une coupure en plein
    # milieu ne peut plus laisser un progress.json à moitié écrit.
    tmp = PROGRESS_FILE + ".tmp"
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(_data, f, ensure_ascii=False, indent=2)
        os.replace(tmp, PROGRESS_FILE)
    except Exception:
        pass


def get_state(sid):
    """Retourne (en le créant au besoin) le profil de l'élève `sid`."""
    with _lock:
        d = _load()
        if sid not in d:
            d[sid] = dict(_DEFAULT)
            _save()
        # complète les clés manquantes si le format évolue
        for k, v in _DEFAULT.items():
            d[sid].setdefault(k, v)
        return dict(d[sid])


def set_unlocked(sid, key):
    """Marque `key` (une clé de _DEFAULT) à True pour l'élève et sauvegarde."""
    if key not in _DEFAULT:
        return
    with _lock:
        d = _load()
        d.setdefault(sid, dict(_DEFAULT))[key] = True
        _save()
