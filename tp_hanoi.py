#!/usr/bin/env python3
"""
TP Tours de Hanoï
Usage : python tp_hanoi.py
"""
import os, sys, webbrowser, threading

os.environ.setdefault("PYGAME_HIDE_SUPPORT_PROMPT", "hide")   # pas de bandeau pygame

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)

PORT      = 5678

# La progression (ex3/ex4 débloqués) est désormais persistée par élève
# dans progress.json — voir tp/progress.py.

from tp.server import ThreadingHTTPServer, Handler


def main():
    url = f"http://localhost:{PORT}/tp"
    # Erreur fréquente : lancer le TP sans avoir activé le venv → pygame introuvable.
    try:
        import pygame  # noqa: F401
    except ImportError:
        print("\n  ⚠  pygame n'est pas installé pour ce Python.")
        print("     Lance d'abord :  bash setup.sh")
        print("     puis :           source .venv/bin/activate")
        print("     et enfin :       python tp_hanoi.py\n")
        print("  (Le TP démarre quand même, mais « Tester » et « Lancer le jeu » ne marcheront pas.)\n")
    try:
        srv = ThreadingHTTPServer(("localhost", PORT), Handler)
    except OSError:
        # Le TP est sans doute déjà lancé (double lancement) : on ouvre simplement la page.
        print(f"\n  Le TP est déjà lancé (ou le port {PORT} est occupé).")
        print(f"  → Ouvre {url} dans ton navigateur.\n")
        webbrowser.open(url)
        return
    print(f"\n  TP Tours de Hanoï")
    print(f"  ─────────────────────────────")
    print(f"  → {url}")
    print(f"\n  Ctrl+C pour arrêter\n")
    threading.Timer(1.2, lambda: webbrowser.open(url)).start()
    try:    srv.serve_forever()
    except KeyboardInterrupt: print("\n  Au revoir !")

if __name__ == "__main__":
    main()