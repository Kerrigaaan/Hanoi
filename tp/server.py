# Serveur HTTP
import json
import os
import uuid
from http.cookies import SimpleCookie
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn
from urllib.parse import urlparse

from tp.exercises import EXERCISES
from tp.pages     import HTML
from tp.logic     import run_test, launch_pygame, check_syntax
from tp           import progress

STATIC_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "static")
_CTYPES = {".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8",
           ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2"}
# Sous-dossiers de static/ autorisés (les polices embarquées vivent dans static/fonts/).
_STATIC_SUBDIRS = {"fonts"}

class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def _sid(self):
        """Identifiant d'élève lu dans le cookie hanoi_sid (ou 'default')."""
        raw = self.headers.get("Cookie")
        if raw:
            ck = SimpleCookie()
            ck.load(raw)
            if "hanoi_sid" in ck:
                return ck["hanoi_sid"].value
        return "default"

    def _send_json(self, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", len(body))
        self.end_headers()
        self.wfile.write(body)

    def _serve_static(self, p):
        # /static/x.css ou /static/fonts/x.woff2 — jamais de remontée de dossier (« .. »)
        parts = [x for x in p[len("/static/"):].split("/") if x]
        if len(parts) == 2 and parts[0] in _STATIC_SUBDIRS:
            sub, name = parts
        else:
            sub, name = "", os.path.basename(p)
        name = os.path.basename(name)
        path = os.path.join(STATIC_DIR, sub, name)
        if not os.path.isfile(path):
            self.send_response(404); self.end_headers(); return
        with open(path, "rb") as f:
            body = f.read()
        ctype = _CTYPES.get(os.path.splitext(name)[1], "application/octet-stream")
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", len(body))
        if sub == "fonts":
            self.send_header("Cache-Control", "max-age=86400")   # les polices ne changent pas
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        p = urlparse(self.path).path

        if p.startswith("/static/"):
            self._serve_static(p)
            return

        if p == "/api/state":
            # Toute la progression : exN_passed (test réussi), exN_unlocked (jeu gagné)
            self._send_json(progress.get_state(self._sid()))
            return

        if p == "/" or p == "":
            self.send_response(302)
            self.send_header("Location", "/tp")
            self.end_headers()
            return

        if p == "/docs":
            # Documentation intégrée dans /tp — redirige
            self.send_response(302)
            self.send_header("Location", "/tp")
            self.end_headers()
            return

        if p == "/tp":
            # Page des exercices
            ex_json = json.dumps(
                [dict({k: ex[k] for k in
                       ("id","num","title","instructions","starter","unlock_after","has_launch","code_label")},
                      has_test=bool(ex.get("checks")), hints=ex.get("hints", []))
                 for ex in EXERCISES], ensure_ascii=False)
            # « </script> » dans un indice ou un énoncé fermerait la balise <script> de la page
            ex_json = ex_json.replace("</", "<\\/")
            page = HTML.replace("%EXERCISES_JSON%", ex_json).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", len(page))
            # Donne un identifiant d'élève persistant au premier passage
            if self._sid() == "default":
                sid = uuid.uuid4().hex
                self.send_header("Set-Cookie", f"hanoi_sid={sid}; Path=/; Max-Age=31536000; SameSite=Lax")
            self.end_headers()
            self.wfile.write(page)
            return

        self.send_response(404); self.end_headers()

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            n    = int(self.headers.get("Content-Length", 0))
            data = json.loads(self.rfile.read(n) or b"{}")
            if not isinstance(data, dict):
                raise ValueError("objet JSON attendu")
            if not isinstance(data.get("codes", {}), dict):
                data["codes"] = {}
        except Exception:
            # Requête abîmée : on répond proprement au lieu de couper la connexion.
            self._send_json({"ok": False, "message": "❌ Requête invalide."})
            return
        if path == "/api/check":
            # Vérification de syntaxe « en direct » pour l'éditeur (souligné rouge).
            self._send_json(check_syntax(data.get("code", "")))
        elif path == "/api/test":
            ex_id  = data.get("ex_id", "")
            result = run_test(ex_id, data.get("codes", {}))
            if result["ok"]:
                # mémorise la réussite (sinon l'exercice suivant se reverrouille au rechargement)
                progress.set_unlocked(self._sid(), f"{ex_id}_passed")
            self._send_json(result)
        elif path == "/api/launch":
            ex_id = data.get("ex_id", "")
            ok, msg, game_ok, console = launch_pygame(data.get("codes", {}), ex_id=ex_id,
                                                      sound=bool(data.get("son")))
            if game_ok:
                progress.set_unlocked(self._sid(), f"{ex_id}_unlocked")
            self._send_json({"ok": ok, "message": msg, "game_success": game_ok,
                             "console": console})
        else:
            self.send_response(404); self.end_headers()
