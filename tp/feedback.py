# Aide aux élèves : traduit les erreurs Python en messages clairs, en français,
# et fournit quelques outils d'analyse du code (AST) partagés par le serveur
# (tp/logic.py) et l'exécuteur de tests (tp/_test_subprocess.py).
#
# Ce module ne dépend ni de pygame ni du reste du TP : il peut être importé partout.
import ast
import difflib
import re
import textwrap

# Code source de chaque exercice (ex_id → code), pour citer la ligne fautive.
SOURCES = {}
# Numéro affiché de chaque exercice (ex_id → "3").
EX_NUMS = {}

POLE_ATTRS = ["num_disks", "upper_disk"]
DISK_ATTRS = ["width"]
POLE_NAMES = ["A", "B", "C"]
# Fonctions du TP et l'exercice où elles s'écrivent (pour expliquer un NameError).
TP_FUNCS = {"is_game_over": "1", "is_move_valid": "2", "play": "3", "play_rec": "5"}
# Comment le jeu appelle chaque fonction du TP.
TP_SIGNATURES = {
    "is_game_over":  "is_game_over(poles)",
    "is_move_valid": "is_move_valid(poles, source, destination)",
    "play":          "play(num_disks, poles)",
    "play_rec":      "play_rec(num_disks, poles, start, middle, end)",
}
# Nombre de valeurs avec lequel le jeu appelle chaque fonction, et un exemple d'appel.
GAME_ARITY = {"is_game_over": 1, "is_move_valid": 3, "play": 2, "play_rec": 2}
GAME_CALLS = {"is_game_over": "is_game_over(poles)",
              "is_move_valid": "is_move_valid(poles, 'A', 'B')",
              "play": "play(3, poles)", "play_rec": "play_rec(3, poles)"}
# Noms de paramètres : ils n'existent qu'à l'intérieur de la fonction.
PARAM_NAMES = {"poles", "source", "destination", "num_disks", "start", "middle", "end"}

# Erreurs typiques de débutant : mot-clé avec une majuscule, ou écrit en français.
PY_WORDS = ["return", "if", "elif", "else", "while", "for", "def", "yield", "pass", "and",
            "or", "not", "in", "is", "import", "from", "break", "continue", "print",
            "True", "False", "None", "range", "len"]
FRENCH_WORDS = {
    "si": "if", "sinon": "else", "sinonsi": "elif", "tant": "while", "tantque": "while",
    "pour": "for", "retourne": "return", "retourner": "return", "renvoie": "return",
    "renvoyer": "return", "renvoi": "return", "vrai": "True", "faux": "False", "rien": "None",
    "et": "and", "ou": "or", "non": "not", "dans": "in", "définir": "def", "definir": "def",
    "fonction": "def", "afficher": "print", "affiche": "print", "rendre": "yield",
    "passer": "pass", "longueur": "len",
}
CURLY_QUOTES = "‘’‚‛“”„«»′″`´"


def word_hint(word):
    """Indice pour un mot que Python ne connaît pas : majuscules, français…"""
    if not word:
        return None
    for w in PY_WORDS:
        if word != w and word.lower() == w.lower():
            return (f"Python fait la différence entre majuscules et minuscules : écris "
                    f"« {w} » et pas « {word} ».")
    fr = FRENCH_WORDS.get(word.lower())
    if fr:
        tip = " (« tant que » s'écrit while)" if fr == "while" else ""
        return (f"« {word} » n'existe pas en Python : les mots de Python sont en anglais. "
                f"Écris « {fr} »{tip}.")
    return None


def _code_part(line):
    """La ligne sans ses chaînes de caractères ni son commentaire."""
    line = re.sub(r"'[^']*'|\"[^\"]*\"", "''", line or "")
    return line.split("#", 1)[0]

# Fichier « virtuel » utilisé pour compiler le code d'un exercice : <ex3>, <ex4>…
_FILE_RE = re.compile(r"^<(ex\w+)>$")


class StudentTimeout(BaseException):
    """Levée par le chien de garde quand une fonction de l'élève ne rend pas la main.
    Hérite de BaseException pour ne pas être avalée par un « except Exception »."""


# ── Analyse du code (AST) ────────────────────────────────────────────────────
def is_stub(node) -> bool:
    """Une fonction dont le corps n'est que « pass » (code de départ non rempli)."""
    return all(isinstance(n, ast.Pass) for n in node.body)


STARTER_COMMENT = "Écrire votre code en dessous de ce commentaire."


def explain_stub(name, node, code):
    """Pourquoi une fonction est encore vide : souvent, le code est bien écrit… mais
    pas décalé sous le « def », ou écrit dans le commentaire. Renvoie {"msg", "line"}."""
    try:
        tree = ast.parse(code)
    except SyntaxError:
        tree = None
    if tree is not None:
        after = [st for st in tree.body if st.lineno > node.lineno
                 and not isinstance(st, (ast.FunctionDef, ast.ClassDef, ast.Import, ast.ImportFrom))]
        if after:
            return {"msg": (f"Ton code (à partir de la ligne {after[0].lineno}) n'est pas décalé "
                            f"sous la ligne « def {name}(...) » : il ne fait donc pas partie de "
                            f"la fonction. Sélectionne ces lignes, appuie sur Tab pour les décaler, "
                            f"puis enlève « pass »."),
                    "line": after[0].lineno}
    lines = code.splitlines()
    for i in range(node.lineno, min(node.end_lineno, len(lines)) + 1):
        ln = lines[i - 1]
        if "#" in ln:
            comment = ln.split("#", 1)[1].replace(STARTER_COMMENT, "")
            if re.search(r"\b(return|yield|if|while|for)\b|poles|==", comment):
                return {"msg": ("Ton code est écrit dans un commentaire, après le # : Python "
                                "ignore tout ce qui suit un #. Mets ton code sur une nouvelle "
                                "ligne, sous le commentaire, à la place de « pass »."),
                        "line": i}
    return {"msg": f"Tu n'as pas encore écrit {name}() : remplace « pass » par ton code.",
            "line": node.body[0].lineno}


def top_level_functions(code: str) -> dict:
    """{nom: nœud ast} des fonctions définies au niveau module ({} si code invalide)."""
    try:
        tree = ast.parse(textwrap.dedent(code or ""))
    except SyntaxError:
        return {}
    return {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}


def is_recursive(code: str, func_name: str) -> bool:
    """True si la fonction `func_name` s'appelle elle-même quelque part dans son corps."""
    try:
        tree = ast.parse(textwrap.dedent(code or ""))
    except SyntaxError:
        return False
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef) and node.name == func_name:
            for sub in ast.walk(node):
                if (isinstance(sub, ast.Call) and isinstance(sub.func, ast.Name)
                        and sub.func.id == func_name):
                    return True
    return False


# ── Localisation de l'erreur dans le code de l'élève ─────────────────────────
def where(ex_id, line, current=None) -> str:
    """« ligne 4 » si l'erreur est dans l'exercice en cours, sinon « exercice 2, ligne 4 »."""
    if not line:
        return ""
    if ex_id and current and ex_id != current:
        return f"exercice {EX_NUMS.get(ex_id, ex_id)}, ligne {line}"
    return f"ligne {line}"


def line_text(ex_id, line) -> str:
    lines = (SOURCES.get(ex_id) or "").splitlines()
    if line and 1 <= line <= len(lines):
        return lines[line - 1].strip()
    return ""


def student_frame(tb, with_func=False):
    """(ex_id, ligne) de la frame la plus profonde située dans le code de l'élève.
    with_func=True : renvoie aussi le nom de la fonction (« <module> » = hors fonction)."""
    found = (None, None, None)
    while tb is not None:
        m = _FILE_RE.match(tb.tb_frame.f_code.co_filename)
        if m:
            found = (m.group(1), tb.tb_lineno, tb.tb_frame.f_code.co_name)
        tb = tb.tb_next
    return found if with_func else found[:2]


def describe_function(fn):
    """Ce que contient une fonction de l'élève : print, return avec valeur, yield."""
    out = {"print": False, "return_value": False, "yield": False}
    code = getattr(fn, "__code__", None)
    m = _FILE_RE.match(code.co_filename) if code else None
    if not m:
        return out
    try:
        tree = ast.parse(SOURCES.get(m.group(1), ""))
    except SyntaxError:
        return out
    for node in ast.walk(tree):
        if (isinstance(node, ast.FunctionDef) and node.name == fn.__name__
                and node.lineno == code.co_firstlineno):
            for sub in ast.walk(node):
                if isinstance(sub, ast.Call) and isinstance(sub.func, ast.Name) and sub.func.id == "print":
                    out["print"] = True
                elif isinstance(sub, ast.Return) and sub.value is not None:
                    out["return_value"] = True
                elif isinstance(sub, (ast.Yield, ast.YieldFrom)):
                    out["yield"] = True
    return out


def fmt_value(v, limit=60) -> str:
    """Représentation courte d'une valeur renvoyée par l'élève."""
    try:
        r = repr(v)
    except Exception:
        r = f"<{type(v).__name__}>"
    return r if len(r) <= limit else r[:limit - 1] + "…"


def type_fr(v) -> str:
    return {bool: "un booléen", int: "un nombre entier", float: "un nombre à virgule",
            str: "du texte", list: "une liste", tuple: "un tuple", dict: "un dictionnaire",
            type(None): "None"}.get(type(v), f"un objet {type(v).__name__}")


# ── Erreurs de syntaxe ───────────────────────────────────────────────────────
def syntax_line_hint(msg, text, lineno=None):
    """Indice précis tiré du texte de la ligne fautive (erreurs de débutant)."""
    low = (msg or "").lower()
    line = text or ""
    if "unexpected indent" in low and lineno == 1:
        return ("la ligne 1 ne doit pas commencer par des espaces. As-tu effacé la ligne "
                "« def … » ? Le bouton « ↺ Code de départ » permet de la retrouver")
    if "after function definition" in low:
        return ("ta fonction est vide : écris ton code sous la ligne « def », décalé de "
                "4 espaces (ou remets « pass »)")
    if "'return' outside function" in low or "'yield' outside function" in low:
        kw = "return" if "return" in low else "yield"
        return (f"« {kw} » est en dehors de la fonction : décale cette ligne de 4 espaces "
                f"(touche Tab) pour qu'elle soit à l'intérieur")
    for ch in line:
        if ch in CURLY_QUOTES:
            return (f"« {ch} » n'est pas un guillemet de Python (copier-coller ?). Utilise "
                    f"l'apostrophe droite ' (touche 4) ou le guillemet \" (touche 3)")
    if "\u00a0" in line or "\u202f" in line:
        return "un espace spécial s'est glissé dans la ligne (copier-coller ?) : retape les espaces"
    generic = ("invalid syntax" in low or "expected ':'" in low or "invalid character" in low)
    if not generic:
        return None
    code = _code_part(line)
    if re.search(r"\belse\s+if\b", code):
        return "en Python, « sinon si » s'écrit « elif » (et pas « else if »)"
    for word in re.findall(r"[A-Za-zÀ-ÿ_]+", code):
        hint = word_hint(word)
        if hint:
            return _lower_first(hint).rstrip(".")
    return None


def _lower_first(text):
    """Minuscule en début de phrase, sauf pour un nom propre (Python) ou du code."""
    if not text or text.startswith("Python") or text[0] in "«'\"":
        return text
    return text[0].lower() + text[1:]


def fr_syntax_cause(msg: str, text: str = None, lineno: int = None) -> str:
    """Traduit en français clair (pour des enfants) le message d'erreur de syntaxe.
    `text` (la ligne fautive) permet un indice plus précis."""
    precise = syntax_line_hint(msg, text, lineno)
    if precise:
        return precise
    raw = msg or ""
    low = raw.lower()

    # « '(' was never closed », « '[' was never closed », etc.
    m = re.search(r"'(.)' was never closed", raw)
    if m:
        noms = {'(': "une parenthèse « ( »", '[': "un crochet « [ »",
                '{': "une accolade « { »"}
        return f"{noms.get(m.group(1), 'un symbole')} n'a jamais été fermé(e)"

    table = [
        ("expected ':'",                 "il manque un deux-points « : » en fin de ligne"),
        ("expected an indented block",   "il manque un bloc indenté : après « : », la ligne suivante doit commencer par 4 espaces"),
        ("unexpected indent",            "indentation inattendue : trop d'espaces au début de la ligne"),
        ("unindent does not match",      "l'indentation ne correspond à aucun niveau précédent"),
        ("inconsistent use of tabs",     "mélange de tabulations et d'espaces : utilise seulement des espaces"),
        ("unterminated string",          "une chaîne de caractères n'est pas fermée : il manque un guillemet"),
        ("eol while scanning string",    "une chaîne de caractères n'est pas fermée : il manque un guillemet"),
        ("unexpected eof",               "le code s'arrête trop tôt : un bloc ou une parenthèse n'est pas terminé"),
        ("eof in multi-line",            "une parenthèse ou une chaîne n'est jamais fermée"),
        ("missing parentheses in call to 'print'", "il manque des parenthèses : écris print(...)"),
        ("invalid character",            "un caractère invalide s'est glissé dans le code (copier-coller ?)"),
        ("'return' outside function",    "« return » n'est permis qu'à l'intérieur d'une fonction (vérifie l'indentation)"),
        ("'yield' outside function",     "« yield » n'est permis qu'à l'intérieur d'une fonction (vérifie l'indentation)"),
        ("cannot assign to",             "on ne peut pas affecter ici (« = » au lieu de « == » ?)"),
        ("invalid syntax. maybe you meant '==' or ':=' instead of '='?",
                                         "« = » sert à ranger une valeur ; pour comparer, écris « == »"),
        ("invalid syntax",               "syntaxe invalide : vérifie la ponctuation (« : », parenthèses, guillemets, virgules)"),
    ]
    for key, fr in table:
        if key in low:
            return fr
    return "syntaxe invalide : vérifie la ponctuation (« : », parenthèses, guillemets, virgules)"


def explain_syntax(e: SyntaxError, ex_id, current=None) -> dict:
    line = e.lineno or 1
    kind = "indentation" if isinstance(e, IndentationError) else "erreur d'écriture"
    loc = where(ex_id, line, current)
    text = e.text if e.text is not None else line_text(ex_id, line)
    msg = f"{loc[0].upper() + loc[1:]} — {kind} : {fr_syntax_cause(e.msg, text, line)}."
    if ex_id and current and ex_id != current:
        msg += f" Corrige d'abord l'exercice {EX_NUMS.get(ex_id, ex_id)}."
    return {"msg": msg, "ex_id": ex_id, "line": line}


# ── Erreurs à l'exécution ────────────────────────────────────────────────────
def _closest(word, choices):
    m = difflib.get_close_matches(word, choices, n=1, cutoff=0.6)
    return m[0] if m else None


def _explain_message(exc, available_names=(), at_module=False) -> str:
    """Le cœur : une explication claire selon le type et le texte de l'erreur.
    at_module=True : l'erreur vient d'une ligne située hors de toute fonction."""
    name = type(exc).__name__
    text = str(exc)

    if isinstance(exc, StudentTimeout):
        return ("ta fonction tourne en boucle sans jamais s'arrêter (ou sans jamais faire de "
                "« yield »). Vérifie la condition de ta boucle while.")

    if isinstance(exc, RecursionError):
        return ("ta fonction s'appelle elle-même sans fin. Il manque un cas de base "
                "(par ex. « if num_disks == 0: return ») ou num_disks ne diminue pas "
                "à chaque appel.")

    if isinstance(exc, AttributeError):
        m = re.search(r"'(\w+)' object has no attribute '(\w+)'", text)
        if m:
            obj, attr = m.groups()
            if obj == "NoneType":
                if attr == "width":
                    return ("tu lis « .width » sur un poteau vide : quand il n'y a aucun disque, "
                            "upper_disk vaut None (rien). Vérifie d'abord que le poteau n'est pas "
                            "vide avec num_disks.")
                return (f"tu essaies d'utiliser « .{attr} » sur None (rien). "
                        f"Une variable ou une fonction n'a pas renvoyé de valeur.")
            if obj == "str" and attr in POLE_ATTRS:
                return (f"« .{attr} » est utilisé sur un texte (le NOM d'un poteau, comme 'A'). "
                        f"Pour avoir le poteau lui-même, écris poles[source].{attr} "
                        f"au lieu de source.{attr}.")
            if obj == "Pole":
                sugg = _closest(attr, POLE_ATTRS)
                if attr == "width":
                    return ("un poteau n'a pas de largeur : c'est son disque du sommet qui en a "
                            "une. Écris poles['A'].upper_disk.width.")
                return (f"un poteau n'a pas d'attribut « {attr} ». "
                        + (f"Voulais-tu dire « {sugg} » ? " if sugg else "")
                        + "Ce qui existe : num_disks, upper_disk.")
            if obj == "Disk":
                if attr in POLE_ATTRS:
                    return (f"« .{attr} » appartient aux poteaux, pas aux disques. "
                            f"Un disque n'a que « width ».")
                return f"un disque n'a pas d'attribut « {attr} ». Ce qui existe : width."
            if obj == "dict" and attr in POLE_ATTRS:
                return (f"poles contient TOUS les poteaux : choisis-en un d'abord, "
                        f"par ex. poles['A'].{attr}.")
            if obj == "dict" and attr.upper() in POLE_NAMES:
                return (f"pour choisir un poteau, écris poles['{attr.upper()}'] avec des crochets "
                        f"et des guillemets (et pas poles.{attr}).")
            if obj == "int" and attr in POLE_ATTRS + DISK_ATTRS:
                return (f"« .{attr} » est utilisé sur un nombre. "
                        f"num_disks est déjà un nombre : pas besoin d'ajouter « .{attr} ».")
        return f"attribut inconnu ({text})."

    if isinstance(exc, KeyError):
        key = exc.args[0] if exc.args else None
        if isinstance(key, str):
            if key.upper() in POLE_NAMES and key not in POLE_NAMES:
                return (f"le poteau '{key}' n'existe pas : les noms sont en MAJUSCULES "
                        f"('A', 'B', 'C').")
            return (f"le poteau {key!r} n'existe pas. Les poteaux s'appellent 'A', 'B' et 'C' "
                    f"(avec des guillemets).")
        return f"la clé {key!r} n'existe pas dans le dictionnaire."

    if isinstance(exc, NameError):
        m = re.search(r"name '([^']+)' is not defined", text)
        nom = m.group(1) if m else text
        if nom in ("A", "B", "C"):
            return (f"« {nom} » sans guillemets est vu comme une variable. "
                    f"Pour parler du poteau, écris '{nom}' (avec des guillemets).")
        if nom in TP_FUNCS:
            return (f"{nom}() n'est pas disponible : elle s'écrit dans l'exercice "
                    f"{TP_FUNCS[nom]}, qui est vide ou contient une erreur.")
        if nom in PARAM_NAMES and at_module:
            return (f"« {nom} » n'existe qu'à l'intérieur de la fonction (c'est un de ses "
                    f"paramètres). Cette ligne est en dehors de la fonction : décale-la de "
                    f"4 espaces pour qu'elle soit dedans.")
        hint = word_hint(nom)
        if hint:
            return _lower_first(hint)
        sugg = _closest(nom, list(available_names))
        return (f"le nom « {nom} » n'est pas reconnu."
                + (f" Voulais-tu dire « {sugg} » ?" if sugg else
                   " Vérifie l'orthographe, ou qu'il est bien défini avant d'être utilisé."))

    if isinstance(exc, TypeError):
        if "not supported between instances of 'Disk'" in text:
            return ("on ne peut pas comparer deux disques directement : compare leurs largeurs "
                    "avec « .width ».")
        if "not supported between instances of 'Pole'" in text:
            return ("on ne peut pas comparer deux poteaux directement : compare leur nombre de "
                    "disques (num_disks) ou la largeur de leur disque du sommet.")
        if "'NoneType'" in text and "not supported" in text:
            return ("une des valeurs comparées vaut None (rien) : un poteau vide n'a pas de "
                    "disque au sommet. Vérifie d'abord num_disks.")
        if "object of type 'Pole' has no len()" in text:
            return "len() ne marche pas sur un poteau : utilise poles['A'].num_disks."
        if "'Pole' object is not subscriptable" in text:
            return ("un poteau ne s'utilise pas avec des crochets : écris poles['A'].num_disks "
                    "ou poles['A'].upper_disk.")
        if "'Pole' object is not iterable" in text:
            return "on ne peut pas parcourir un poteau avec for : utilise num_disks."
        if "'NoneType' object is not iterable" in text:
            return ("tu parcours (ou « yield from ») quelque chose qui vaut None : la fonction "
                    "appelée ne contient sans doute pas de yield.")
        if "'dict' object is not callable" in text:
            return ("pour choisir un poteau, utilise des crochets : poles['A'] "
                    "(et pas des parenthèses comme poles('A')).")
        if "'int' object is not callable" in text:
            return ("tu as mis des parenthèses après un nombre : num_disks s'écrit "
                    "sans parenthèses (ce n'est pas une fonction).")
        m = re.search(r"(\w+)\(\) takes (\d+) positional arguments? but (\d+) (?:was|were) given",
                      text)
        if m:
            fn, want, got = m.groups()
            sig = TP_SIGNATURES.get(fn)
            return (f"{fn}() est appelée avec {got} valeur(s) mais n'en accepte que {want}."
                    + (f" Elle s'utilise ainsi : {sig}." if sig else
                       f" Vérifie les paramètres entre parenthèses après « def {fn} »."))
        m = re.search(r"(\w+)\(\) missing (\d+) required positional arguments?: (.+)", text)
        if m:
            fn, _, missing = m.groups()
            sig = TP_SIGNATURES.get(fn)
            return (f"il manque des valeurs dans l'appel de {fn}() : {missing}."
                    + (f" Elle s'utilise ainsi : {sig}." if sig else
                       " Vérifie que tu lui donnes bien tous ses paramètres."))
        return f"opération impossible sur ces valeurs ({text})."

    if isinstance(exc, IndexError):
        return ("tu demandes une case qui n'existe pas dans une liste (index trop grand). "
                f"({text})")
    if isinstance(exc, ZeroDivisionError):
        return "division par zéro."
    if isinstance(exc, EOFError):
        return ("input() ne peut pas être utilisé ici : le jeu ne peut pas te poser de "
                "question. Retire l'appel à input().")
    if isinstance(exc, (ValueError, AssertionError)) and text:
        return f"{name} : {text}"
    return f"{name}" + (f" : {text}" if text else "")


def explain_exception(exc, current=None, available_names=()) -> dict:
    """Explication complète : {"msg", "ex_id", "line"} (ligne dans le code de l'élève)."""
    ex_id, line, func = student_frame(exc.__traceback__, with_func=True)
    at_module = (func == "<module>")
    detail = _explain_message(exc, available_names, at_module)
    if at_module and "en dehors de la fonction" not in detail:
        detail += (" (Cette ligne n'est dans aucune fonction : si elle fait partie de ta "
                   "fonction, décale-la de 4 espaces. Pas besoin d'appeler ta fonction "
                   "toi-même : le bouton Tester s'en charge.)")
    loc = where(ex_id, line, current)
    if loc:
        code = line_text(ex_id, line)
        msg = f"{loc[0].upper() + loc[1:]}" + (f" (« {code} »)" if code else "") + f" : {detail}"
    elif re.match(r"^\w+\(\)", detail):      # commence par un nom de fonction : pas de majuscule
        msg = detail
    else:
        msg = detail[0].upper() + detail[1:]
    return {"msg": msg, "ex_id": ex_id, "line": line}


# ── Sortie console de l'élève (print) ────────────────────────────────────────
class CappedWriter:
    """Capture ce que l'élève affiche avec print(), sans dépasser `limit` caractères
    (un print dans une boucle infinie ne doit pas saturer la mémoire)."""

    def __init__(self, limit=6000):
        self.limit = limit
        self.parts = []
        self.size = 0
        self.truncated = False

    def write(self, s):
        if self.size < self.limit:
            part = s[:self.limit - self.size]
            self.parts.append(part)
            self.size += len(part)
            if len(part) < len(s):
                self.truncated = True
        elif s:
            self.truncated = True
        return len(s)

    def flush(self):
        pass

    def getvalue(self):
        out = "".join(self.parts)
        if self.truncated:
            out += "\n… (affichage coupé : trop de lignes)"
        return out
