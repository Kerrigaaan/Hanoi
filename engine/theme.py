"""Le thème de la fenêtre de jeu : la nuit au bord du lac, comme la page web.

Tout est dessiné avec pygame, sans image : le paysage (ciel, astre, pitons calcaires,
brume, lac et reflets, pagode sur son îlot) est peint UNE fois pour une taille de
fenêtre, puis simplement recopié à chaque image. Ce qui bouge (étoiles qui scintillent,
traînée de lune sur l'eau, lucioles, fenêtres de la pagode) est léger à dessiner.

Deux ambiances : « nuit » (la partie) et « aube » (l'écran de félicitations).
"""
import math
import os
import random

import pygame

# ── Palette : les mêmes couleurs que la page (static/style-theme.css) ─────────────
NUIT = (16, 14, 43)
INDIGO = (28, 24, 72)
VELOURS = (38, 32, 88)
BORD = (53, 46, 116)
BORD2 = (74, 65, 148)
IVOIRE = (246, 242, 255)
BRUME = (189, 183, 230)
BRUME2 = (143, 136, 196)
OR = (245, 193, 90)
OR_CLAIR = (255, 216, 138)
OR_TIGE = (201, 144, 42)
JADE = (66, 220, 163)
CORAIL = (255, 125, 125)
CIEL = (163, 188, 255)

# Les disques : les couleurs de la tour de l'en-tête de la page (static/motion.js)
DISK_RGB = [(220, 70, 70), (230, 140, 50), (210, 195, 50), (80, 180, 80),
            (60, 130, 210), (140, 80, 200), (200, 80, 160)]

# ── Polices : celles de la page, converties en TTF (assets/fonts) ─────────────────
FONTS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "fonts")
_FONT_FILES = {"titre": "fraunces-titre.ttf", "texte": "atkinson-400.ttf",
               "gras": "atkinson-700.ttf", "code": "jetbrains-mono.ttf"}
_FONTS = {}


def _forget_fonts():
    """pygame.quit() rend les polices inutilisables : on les oublie (la fenêtre des
    félicitations, ouverte après celle du jeu, recharge les siennes)."""
    _FONTS.clear()


def font(kind, size):
    """Police du thème (« titre », « texte », « gras », « code ») ; repli sur la police
    système si le fichier manque, pour que le jeu s'ouvre quand même."""
    size = max(8, int(size))
    key = (kind, size)
    f = _FONTS.get(key)
    if f is None:
        if not pygame.font.get_init():
            pygame.font.init()
        if not _FONTS:
            # pygame oublie ses fonctions de fin après chaque pygame.quit() : on se réinscrit
            # à chaque nouvelle session (première police chargée).
            pygame.register_quit(_forget_fonts)
        try:
            f = pygame.font.Font(os.path.join(FONTS_DIR, _FONT_FILES[kind]), size)
        except Exception:
            f = pygame.font.SysFont(None, int(size * 1.3), bold=kind in ("titre", "gras"))
        _FONTS[key] = f
    return f


def wrap(text, fnt, max_w):
    """Coupe un texte en lignes qui tiennent dans max_w pixels."""
    lines = []
    for para in str(text).split("\n"):
        words, cur = para.split(" "), ""
        for w in words:
            test = (cur + " " + w).strip()
            if cur and fnt.size(test)[0] > max_w:
                lines.append(cur)
                cur = w
            else:
                cur = test
        lines.append(cur)
    return lines


def text(surface, s, fnt, color, pos, anchor="topleft", shadow=True, alpha=255, halo=False):
    """Écrit un texte (avec une ombre douce pour rester lisible sur le décor).
    halo=True : une pénombre douce derrière le texte, pour un fond très clair (l'aube)."""
    img = fnt.render(s, True, color)
    rect = img.get_rect(**{anchor: (int(pos[0]), int(pos[1]))})
    if halo:
        g = ellipse_glow(rect.w * 1.25 + 40, rect.h * 2.6, (34, 14, 44), int(150 * alpha / 255))
        surface.blit(g, (rect.centerx - g.get_width() // 2, rect.centery - g.get_height() // 2))
    if shadow:
        sh = fnt.render(s, True, (6, 4, 20))
        sh.set_alpha(int(150 * alpha / 255))
        surface.blit(sh, rect.move(0, max(1, fnt.get_height() // 18)))
    if alpha < 255:
        img.set_alpha(alpha)
    surface.blit(img, rect)
    return rect


# ── Petits outils de dessin ───────────────────────────────────────────────────
def lerp(a, b, t):
    return a + (b - a) * t


def mix(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))


def shade(c, k):
    """k > 0 éclaircit, k < 0 assombrit (k entre -1 et 1)."""
    return mix(c, (255, 255, 255), k) if k >= 0 else mix(c, (0, 0, 0), -k)


def vgradient(w, h, stops, alpha=False):
    """Surface remplie d'un dégradé vertical ; stops = [(t, couleur), …] avec t de 0 à 1."""
    s = pygame.Surface((max(1, w), max(1, h)), pygame.SRCALPHA if alpha else 0)
    stops = sorted(stops)
    for y in range(h):
        t = y / max(1, h - 1)
        for i in range(len(stops) - 1):
            if stops[i][0] <= t <= stops[i + 1][0]:
                (t0, c0), (t1, c1) = stops[i], stops[i + 1]
                k = (t - t0) / max(1e-6, t1 - t0)
                col = tuple(int(c0[j] + (c1[j] - c0[j]) * k) for j in range(len(c0)))
                break
        else:
            col = stops[-1][1]
        s.fill(col, (0, y, w, 1))
    return s


_GLOWS = {}


def glow(radius, color, alpha=255, falloff=2.0, additive=False):
    """Halo rond (mis en cache). additive=True : à poser avec BLEND_RGB_ADD (lumière)."""
    r = max(2, int(radius))
    alpha = max(0, min(255, int(alpha) // 8 * 8))       # par paliers : le cache reste petit
    key = (r, tuple(color), alpha, falloff, additive)
    s = _GLOWS.get(key)
    if s is None:
        s = pygame.Surface((2 * r, 2 * r), 0 if additive else pygame.SRCALPHA)
        steps = min(r, 72)
        for i in range(steps, 0, -1):
            rr = r * i / steps
            k = (1 - (i - 1) / steps) ** falloff
            if additive:
                f = k * alpha / 255
                pygame.draw.circle(s, tuple(int(c * f) for c in color), (r, r), max(1, int(rr)))
            else:
                pygame.draw.circle(s, (*color, int(alpha * k)), (r, r), max(1, int(rr)))
        _GLOWS[key] = s
    return s


def blit_glow(surface, x, y, radius, color, alpha=255, falloff=2.0, additive=False):
    g = glow(radius, color, alpha, falloff, additive)
    surface.blit(g, (int(x - g.get_width() / 2), int(y - g.get_height() / 2)),
                 special_flags=pygame.BLEND_RGB_ADD if additive else 0)


def ellipse_glow(w, h, color, alpha=255, additive=False):
    """Halo ovale : un halo rond étiré (pour la lumière sous un disque, au pied d'une tige)."""
    alpha = max(0, min(255, int(alpha) // 12 * 12))
    w, h = int(w) // 2 * 2, int(h) // 2 * 2
    key = ("ell", w, h, tuple(color), alpha, additive)
    s = _GLOWS.get(key)
    if s is None:
        base = glow(64, color, alpha, 1.8, additive)
        s = pygame.transform.smoothscale(base, (max(2, int(w)), max(2, int(h))))
        _GLOWS[key] = s
    return s


def panel(surface, rect, fill=(24, 20, 64, 222), border=(74, 65, 148), radius=16, top_light=True):
    """Carte translucide aux coins arrondis, comme les cartes de la page."""
    x, y, w, h = [int(v) for v in rect]
    p = pygame.Surface((w, h), pygame.SRCALPHA)
    pygame.draw.rect(p, fill, (0, 0, w, h), border_radius=radius)
    if top_light:
        pygame.draw.rect(p, (255, 255, 255, 12), (2, 2, w - 4, max(4, min(h // 3, 44))), border_radius=radius)
    if border:
        pygame.draw.rect(p, (*border[:3], border[3] if len(border) > 3 else 255), (0, 0, w, h),
                         width=1, border_radius=radius)
    surface.blit(p, (x, y))


def keycap(surface, label, fnt, x, y, h):
    """Une touche de clavier dessinée ; renvoie sa largeur."""
    img = fnt.render(label, True, IVOIRE)
    w = max(h, img.get_width() + h // 2 + 6)
    k = pygame.Surface((w, h), pygame.SRCALPHA)
    pygame.draw.rect(k, (60, 52, 130, 235), (0, 0, w, h), border_radius=h // 4)
    pygame.draw.rect(k, (40, 34, 92, 255), (0, h - 3, w, 3), border_bottom_left_radius=h // 4,
                     border_bottom_right_radius=h // 4)
    pygame.draw.rect(k, (120, 110, 200, 255), (0, 0, w, h), width=1, border_radius=h // 4)
    k.blit(img, img.get_rect(center=(w // 2, h // 2 - 1)))
    surface.blit(k, (int(x), int(y)))
    return w


def arrow(surface, x0, y, x1, color, thick=3):
    """Une flèche horizontale dessinée (les polices du thème n'ont pas « → »)."""
    pygame.draw.line(surface, color, (x0, y), (x1 - thick * 2, y), thick)
    head = max(5, thick * 2 + 2)
    pygame.draw.polygon(surface, color, [(x1, y), (x1 - head, y - head * 0.7), (x1 - head, y + head * 0.7)])


def warning_icon(surface, cx, cy, size, color=CORAIL):
    """Triangle d'alerte dessiné (le symbole ⚠ manque dans les polices)."""
    s = size
    pts = [(cx, cy - s * 0.55), (cx + s * 0.6, cy + s * 0.45), (cx - s * 0.6, cy + s * 0.45)]
    pygame.draw.polygon(surface, color, pts)
    pygame.draw.polygon(surface, shade(color, -0.35), pts, max(1, int(s / 14)))
    pygame.draw.line(surface, (40, 10, 20), (cx, cy - s * 0.18), (cx, cy + s * 0.14), max(2, int(s / 8)))
    pygame.draw.circle(surface, (40, 10, 20), (int(cx), int(cy + s * 0.29)), max(1, int(s / 14)))


def tower_icon(surface, x, y, h, color=OR):
    """Le petit logo de la page : trois barres d'or empilées."""
    bar = max(2, int(h / 4))
    for i, wk in enumerate((0.48, 0.74, 1.0)):
        w = int(h * 1.1 * wk)
        pygame.draw.rect(surface, mix(color, (255, 240, 200), 0.25 - i * 0.1),
                         (int(x + (h * 1.1 - w) / 2), int(y + i * (bar + 1)), w, bar), border_radius=bar // 2)


def bezier(p0, p1, p2, n=10):
    """Points d'une courbe de Bézier quadratique."""
    pts = []
    for i in range(n + 1):
        t = i / n
        a, b, c = (1 - t) ** 2, 2 * (1 - t) * t, t * t
        pts.append((a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]))
    return pts


# ── Les ambiances ─────────────────────────────────────────────────────────────
MOODS = {
    "nuit": {
        "sky": [(0, (8, 7, 26)), (0.42, (20, 17, 58)), (0.78, (44, 34, 100)), (1, (78, 58, 134))],
        "karst": [(66, 56, 132), (42, 35, 98), (24, 20, 62)],
        "rim": (150, 140, 230),
        "mist": (150, 140, 222),
        "lake": [(0, (34, 28, 84)), (0.35, (16, 14, 46)), (1, (6, 5, 20))],
        "orb": (255, 244, 214), "orb_glow": (205, 196, 255), "stars": True,
        "wall": (96, 36, 42), "roof": (36, 32, 74), "roof_edge": (120, 112, 196),
        "win_dim": (78, 40, 34), "rock": (30, 26, 64),
    },
    "aube": {
        "sky": [(0, (34, 28, 88)), (0.3, (88, 58, 140)), (0.6, (206, 118, 142)), (0.84, (255, 176, 120)),
                (1, (255, 214, 156))],
        "karst": [(166, 104, 152), (112, 70, 128), (62, 40, 90)],
        "rim": (255, 206, 160),
        "mist": (255, 196, 170),
        "lake": [(0, (214, 140, 140)), (0.4, (112, 70, 112)), (1, (34, 22, 54))],
        "orb": (255, 236, 180), "orb_glow": (255, 190, 120), "stars": False,
        "wall": (110, 44, 56), "roof": (60, 36, 78), "roof_edge": (255, 190, 150),
        "win_dim": (255, 196, 120), "rock": (60, 36, 76),
    },
}

# Les étages de la pagode (mêmes proportions que celle de la page, static/decor.js)
TIERS = [(148, 50, 36, 16, 20), (120, 36, 32, 15, 18), (98, 31, 28, 14, 16), (80, 27, 25, 13, 15), (64, 23, 22, 12, 14)]


def _peak_profile(u):
    """Profil d'un piton calcaire : flancs raides, sommet arrondi."""
    a = abs(u)
    return 0.0 if a >= 1 else (1 - a ** 2.8) ** 0.42


class Landscape:
    """Le paysage peint une fois pour une taille de fenêtre (voir le haut du fichier)."""

    def __init__(self, w, h, mood="nuit", horizon=0.56, seed=7, orb=(0.14, 0.18), pagoda_x=0.86,
                 pagoda_h=0.24, keep_clear=None):
        self.w, self.h, self.mood = w, h, mood
        self.M = MOODS[mood]
        self.horizon = int(h * horizon)
        self.rng = random.Random(seed)
        self.orb = (int(w * orb[0]), int(h * orb[1]))
        self.orb_r = max(10, int(h * (0.045 if mood == "nuit" else 0.07)))
        self.pagoda_x = int(w * pagoda_x)
        self.pagoda_h = int(h * pagoda_h)
        self.keep_clear = keep_clear            # (x0, x1) : zone sans grand piton (derrière le texte)
        self.windows = []                       # fenêtres de la pagode : (rect, étage)
        self.lanterns = []                      # lanternes des avant-toits : (x, y)
        self.twinkles = []
        self.flies = []
        self.surface = self._paint()

    # -- la peinture -----------------------------------------------------------
    def _paint(self):
        w, h, hz, M, r = self.w, self.h, self.horizon, self.M, self.rng
        top = pygame.Surface((w, hz))           # ce qui est au-dessus de l'eau (sera reflété)
        top.blit(vgradient(w, hz, M["sky"]), (0, 0))
        if M["stars"]:
            self._stars(top)
        self._orb(top)
        self._clouds(top)
        layers = [(0.31, 0.17), (0.23, 0.11), (0.15, 0.06)]
        for i, (hmax, hmin) in enumerate(layers):
            self._karst(top, i, hmax, hmin)
            self._mist(top, hz - int(h * (0.05 - i * 0.012)), int(h * 0.07), 70 - i * 18)
            if i == 0:
                self._far_pagoda(top)
        self._pagoda(top)
        self._mist(top, hz - int(h * 0.025), int(h * 0.05), 90)
        out = pygame.Surface((w, h))
        out.blit(top, (0, 0))
        self._lake(out, top)
        self._fireflies_setup()
        return out

    def _stars(self, s):
        w, hz, r = self.w, self.horizon, self.rng
        for _ in range(int(w * hz / 2600)):
            x, y = r.randrange(w), int(hz * r.random() ** 1.6)
            b = int(110 + 145 * r.random() ** 3 * (1 - y / hz))
            s.fill((b, b, min(255, b + 18)), (x, y, 1, 1))
        # la voie lactée : une bande diagonale de poussière d'étoiles
        for _ in range(int(w * hz / 1500)):
            t = r.random()
            x = int(lerp(-0.1, 1.1, t) * w + r.gauss(0, w * 0.035))
            y = int(lerp(0.05, 0.62, t) * hz + r.gauss(0, hz * 0.05))
            if 0 <= x < w and 0 <= y < hz:
                b = int(70 + 80 * r.random())
                s.fill((b, b - 8, b + 30), (x, y, 1, 1))
        for _ in range(int(w / 40)):           # quelques étoiles brillantes, qui scintilleront
            x, y = r.randrange(w), int(hz * 0.7 * r.random() ** 1.3)
            self.twinkles.append((x, y, r.uniform(0.6, 1.6), r.uniform(0, 6.28), r.choice((1, 1, 2))))

    def _orb(self, s):
        (x, y), R, M = self.orb, self.orb_r, self.M
        blit_glow(s, x, y, R * 9, M["orb_glow"], 60 if self.mood == "nuit" else 120, 1.6, additive=True)
        blit_glow(s, x, y, R * 3.2, M["orb_glow"], 90 if self.mood == "nuit" else 160, 2.2, additive=True)
        disk = pygame.Surface((R * 2 + 2, R * 2 + 2), pygame.SRCALPHA)
        for i in range(R, 0, -1):
            k = i / R
            col = mix(M["orb"], shade(M["orb"], -0.18), k ** 3)
            pygame.draw.circle(disk, (*col, 255), (R + 1, R + 1), i)
        if self.mood == "nuit":                  # les mers de la lune (posées par-dessus, en transparence)
            maria = pygame.Surface(disk.get_size(), pygame.SRCALPHA)
            for dx, dy, rr in ((-0.3, -0.2, 0.32), (0.25, 0.1, 0.24), (-0.05, 0.38, 0.2), (0.35, -0.35, 0.14)):
                pygame.draw.circle(maria, (150, 140, 150, 50), (int(R + 1 + dx * R), int(R + 1 + dy * R)),
                                   max(2, int(rr * R)))
            disk.blit(maria, (0, 0))
        s.blit(disk, (x - R - 1, y - R - 1))

    def _clouds(self, s):
        w, hz, r = self.w, self.horizon, self.rng
        ox, oy = self.orb
        lit = (190, 180, 240) if self.mood == "nuit" else (255, 200, 170)
        for i in range(7):
            cw = int(w * r.uniform(0.18, 0.4))
            ch = max(6, int(hz * r.uniform(0.025, 0.05)))
            cx = int(ox + (r.random() - 0.35) * w * 0.7)
            cy = int(oy + (r.random() - 0.4) * hz * 0.5)
            near = max(0.0, 1 - abs(cx - ox) / (w * 0.5))
            c = pygame.transform.smoothscale(glow(64, lit, int(26 + 40 * near), 1.2), (cw, ch * 2))
            s.blit(c, (cx - cw // 2, cy - ch))

    def _karst(self, s, layer, hmax, hmin):
        w, h, hz, r, M = self.w, self.h, self.horizon, self.rng, self.M
        peaks, cx = [], -w * 0.04
        while cx < w * 1.04:                     # des tours plus hautes que larges, de tailles variées
            pk_h = h * lerp(hmin, hmax, r.random() ** 1.6)
            if self.keep_clear and self.keep_clear[0] < cx < self.keep_clear[1]:
                pk_h *= 0.6
            pw = pk_h * r.uniform(0.2, 0.34)
            tilt = r.uniform(-0.3, 0.3)
            peaks.append((cx, pw * (1 + tilt), pw * (1 - tilt), pk_h, r.uniform(1.8, 3.4), r.uniform(0.3, 0.55)))
            cx += pw * r.uniform(0.75, 1.6)
        ph1, ph2 = r.uniform(0, 6), r.uniform(0, 6)

        def top_at(x):
            y = 0.0
            for pcx, wl, wr, pk_h, pe, qe in peaks:
                u = (x - pcx) / (wl if x < pcx else wr)
                if -1 < u < 1:
                    y = max(y, pk_h * (1 - abs(u) ** pe) ** qe)
            return y + h * 0.012 * (1.2 + math.sin(x * 0.021 + ph1) * 0.5 + math.sin(x * 0.067 + ph2) * 0.3)

        pts = [(0, hz + 2)] + [(x, hz - top_at(x)) for x in range(0, w + 6, 3)] + [(w, hz + 2)]
        base = M["karst"][layer]
        ox = self.orb[0]
        # liseré de lumière du côté de l'astre : le piton clair, puis le même, sombre, décalé
        pygame.draw.polygon(s, mix(base, M["rim"], 0.32 - layer * 0.08), pts)
        shift = 2 + layer
        pygame.draw.polygon(s, base, [(x + (shift if x > ox else -shift), y) for x, y in pts])
        # les stries verticales du calcaire
        streak = pygame.Surface((1, 1), pygame.SRCALPHA)
        dark = shade(base, -0.22)
        for pcx, wl, wr, pk_h, pe, qe in peaks:
            for _ in range(r.randint(2, 5)):
                x = int(pcx + r.uniform(-0.7, 0.7) * (wl + wr) / 2)
                if 0 <= x < w:
                    y0 = hz - top_at(x) + r.uniform(4, 14)
                    ln = pk_h * r.uniform(0.15, 0.55)
                    col = (*dark, r.randint(70, 140))
                    line = pygame.Surface((1, max(1, int(ln))), pygame.SRCALPHA)
                    line.fill(col)
                    s.blit(line, (x, int(y0)))

    def _mist(self, s, y, hh, alpha):
        band = vgradient(self.w, hh * 2, [(0, (*self.M["mist"], 0)), (0.55, (*self.M["mist"], alpha)),
                                          (1, (*self.M["mist"], 0))], alpha=True)
        s.blit(band, (0, y - hh))

    def _far_pagoda(self, s):
        """Une petite pagode lointaine sur un piton (comme sur la page)."""
        x, base, k = int(self.w * 0.26), self.horizon - int(self.h * 0.05), self.h / 1400
        col = mix(self.M["karst"][0], self.M["karst"][1], 0.5)
        y = base
        for i, (bw, bh, ov, up, rh) in enumerate(TIERS):
            bw, bh, ov, rh = bw * k * 0.5, bh * k * 0.5, ov * k * 0.5, rh * k * 0.5
            pygame.draw.rect(s, col, (int(x - bw / 2), int(y - bh), int(bw), int(bh) + 1))
            y -= bh
            pygame.draw.polygon(s, col, [(x - bw / 2 - ov, y + 2), (x + bw / 2 + ov, y + 2),
                                         (x + bw / 4, y - rh), (x - bw / 4, y - rh)])
            y -= rh * 0.8
        pygame.draw.line(s, col, (x, int(y)), (x, int(y - 26 * k)), 1)

    def _pagoda(self, s):
        """La pagode sur son îlot, au bord du lac. Ses fenêtres sont éteintes ; la scène
        les allume (light_pagoda) quand la tour est reconstruite."""
        M, hz = self.M, self.horizon
        k = self.pagoda_h / 330
        cx, base = self.pagoda_x, hz - int(6 * k)
        r = random.Random(2024)
        # l'îlot : rochers et arbres
        pygame.draw.ellipse(s, M["rock"], (int(cx - 150 * k), int(hz - 14 * k), int(300 * k), int(26 * k)))
        for dx in (-128, 118):
            for j in range(9):
                tx = cx + (dx + r.uniform(-26, 26)) * k
                ty = hz - (30 + r.uniform(0, 55)) * k
                pygame.draw.circle(s, shade(M["rock"], -0.25), (int(tx), int(ty)), int(r.uniform(12, 22) * k))
        pygame.draw.rect(s, shade(M["rock"], 0.12), (int(cx - 92 * k), int(base - 4 * k), int(184 * k), int(10 * k)))
        y0 = base - 4 * k
        for i, (bw, bh, ov, up, rh) in enumerate(TIERS):
            bw, bh, ov, up, rh = bw * k, bh * k, ov * k, up * k, rh * k
            body = pygame.Rect(int(cx - bw / 2), int(y0 - bh), int(bw), int(bh) + 1)
            pygame.draw.rect(s, M["wall"], body)
            pygame.draw.rect(s, shade(M["wall"], -0.35), (body.right - max(2, body.w // 7), body.y, max(2, body.w // 7), body.h))
            # fenêtres (la porte au rez-de-chaussée)
            wins = ([(0, 24, 32, True), (-46, 14, 18, False), (46, 14, 18, False)] if i == 0 else
                    [(0, 15, 17, False), (-34, 10, 14, False), (34, 10, 14, False)] if i == 1 else
                    [(0, 13, 15, False), (-26, 8, 12, False), (26, 8, 12, False)] if i == 2 else
                    [(0, 12 - (i - 3) * 2, 14 - (i - 3) * 2, False)])
            for dx, ww, hh, door in wins:
                ww, hh = ww * k, hh * k
                wy = (y0 - hh) if door else (y0 - bh + (bh - hh) / 2 + 2 * k)
                rect = pygame.Rect(int(cx + dx * k - ww / 2), int(wy), max(2, int(ww)), max(2, int(hh)))
                pygame.draw.rect(s, M["win_dim"], rect)
                self.windows.append((rect, i))
            # le toit, aux pointes relevées
            ye, rw, ridge = y0 - bh + 5 * k, bw / 2 + ov, (TIERS[i + 1][0] * k / 2 + 4 * k) if i + 1 < len(TIERS) else 11 * k
            yr = ye - rh
            L0, R0 = cx - rw, cx + rw
            pts = (bezier((L0, ye - up), (L0 + 16 * k, ye + 1), (L0 + 34 * k, ye + 1), 6)
                   + bezier((R0 - 34 * k, ye + 1), (R0 - 16 * k, ye + 1), (R0, ye - up), 6)
                   + bezier((R0, ye - up), (R0 - 22 * k, ye - 6 * k), (cx + ridge, yr), 6)
                   + bezier((cx - ridge, yr), (L0 + 22 * k, ye - 6 * k), (L0, ye - up), 6))
            pygame.draw.polygon(s, M["roof"], pts)
            pygame.draw.lines(s, M["roof_edge"], False, pts[:14], max(1, int(1.4 * k)))
            pygame.draw.line(s, OR_TIGE, (int(L0 + 30 * k), int(ye + 1)), (int(R0 - 30 * k), int(ye + 1)), max(1, int(k)))
            if i <= 2:
                self.lanterns.append((int(L0 + 4 * k), int(ye - up + 7 * k)))
                self.lanterns.append((int(R0 - 4 * k), int(ye - up + 7 * k)))
            y0 = yr + 4 * k
        # la flèche
        sx, sy = int(cx), int(y0)
        pygame.draw.line(s, OR_TIGE, (sx, sy), (sx, int(sy - 48 * k)), max(1, int(2 * k)))
        for j in range(4):
            pygame.draw.ellipse(s, OR_TIGE, (int(sx - (5 - j) * k), int(sy - (10 + j * 8) * k), int((10 - 2 * j) * k) + 1, max(2, int(3 * k))))
        self.spire = (sx, int(sy - 50 * k))
        for lx, ly in self.lanterns:                # lanternes éteintes
            pygame.draw.ellipse(s, (120, 50, 40), (lx - int(3 * k), ly - int(4 * k), int(6 * k) + 1, int(8 * k) + 1))

    def _lake(self, out, top):
        """Le lac : le haut de l'image renversé, assombri, découpé en vaguelettes."""
        w, h, hz, M, r = self.w, self.h, self.horizon, self.M, self.rng
        flipped = pygame.transform.flip(top, False, True)
        depth = h - hz
        y = 0
        while y < depth:
            band = 2 if y < depth * 0.4 else 3
            amp = 1 + (y / max(1, depth)) * 9
            dx = int(math.sin(y * 0.55) * amp + math.sin(y * 0.13 + 1.3) * amp * 0.6)
            out.blit(flipped, (dx, hz + y), (0, y, w, band))
            if dx > 0:
                out.blit(flipped, (dx - w, hz + y), (0, y, w, band))
            elif dx < 0:
                out.blit(flipped, (dx + w, hz + y), (0, y, w, band))
            y += band
        veil = vgradient(w, depth, [(t, (*c, int(120 + 110 * t))) for t, c in M["lake"]], alpha=True)
        out.blit(veil, (0, hz))
        # quelques reflets de lumière à la surface
        for _ in range(int(w / 7)):
            yy = hz + int(depth * r.random() ** 1.7)
            ww = r.randint(6, 40)
            xx = r.randrange(w)
            a = int(26 + 40 * (1 - (yy - hz) / depth))
            line = pygame.Surface((ww, 1), pygame.SRCALPHA)
            line.fill((*mix(M["mist"], (255, 255, 255), 0.4), a))
            out.blit(line, (xx, yy))
        # le rivage lointain : un trait sombre, puis une brume à fleur d'eau
        pygame.draw.line(out, shade(M["karst"][2], -0.3), (0, hz), (w, hz), 2)
        self._mist(out, hz + int(h * 0.01), int(h * 0.03), 60)

    def _fireflies_setup(self):
        r = self.rng
        self.streak = [(r.random() ** 1.3, r.uniform(0.5, 1.0), r.uniform(0, 6.28), r.uniform(-1, 1))
                       for _ in range(34 if self.mood == "nuit" else 52)]
        for _ in range(14):
            self.flies.append((r.uniform(0, self.w), r.uniform(self.horizon - self.h * 0.12, self.horizon + self.h * 0.06),
                               r.uniform(0.3, 0.9), r.uniform(0, 6.28), r.uniform(18, 46)))

    # -- ce qui bouge, à chaque image -----------------------------------------
    def draw_live(self, screen, t, lit=0.0):
        """Étoiles qui scintillent, traînée de l'astre sur l'eau, lucioles, pagode allumée."""
        for x, y, sp, ph, size in self.twinkles:
            a = 0.5 + 0.5 * math.sin(t * sp * 2 + ph)
            if a > 0.25:
                blit_glow(screen, x, y, 3 + size * 2, (210, 205, 255), int(200 * a), 2.4, additive=True)
                screen.fill((255, 255, 255), (x, y, size, size))
        self._orb_streak(screen, t)
        if lit > 0:
            self.light_pagoda(screen, lit, t)
        for x0, y0, sp, ph, rad in self.flies:
            x = x0 + math.sin(t * sp + ph) * rad
            y = y0 + math.sin(t * sp * 1.3 + ph * 2) * rad * 0.4
            a = 0.5 + 0.5 * math.sin(t * 2.2 + ph * 3)
            if a > 0.3:
                blit_glow(screen, x, y, 7, (200, 255, 150), int(170 * a), 2, additive=True)

    def _orb_streak(self, screen, t):
        (ox, _), hz, depth = self.orb, self.horizon, self.h - self.horizon
        warm = (255, 236, 196) if self.mood == "nuit" else (255, 210, 140)
        for i, (f, wk, ph, side) in enumerate(self.streak):
            y = hz + 3 + int(depth * f)
            wv = int((5 + 70 * f) * wk * (0.5 + 0.5 * math.sin(t * 1.7 + ph)))
            x = ox + int(side * (4 + 26 * f) + math.sin(t * 0.9 + ph) * 6 * f)
            a = int((150 if self.mood == "nuit" else 200) * (1 - f) ** 1.2 * (0.55 + 0.45 * math.sin(t * 2.3 + ph * 2)))
            if a > 6 and wv > 1:
                line = pygame.Surface((wv, 2 if f > 0.3 else 1), pygame.SRCALPHA)
                line.fill((*warm, a))
                screen.blit(line, (x - wv // 2, y))

    def light_pagoda(self, screen, p, t=0.0):
        """p de 0 à 1 : les étages s'allument de bas en haut, puis les lanternes."""
        n = len(TIERS)
        k = self.pagoda_h / 330
        for rect, tier in self.windows:
            f = max(0.0, min(1.0, p * (n + 1) - tier))
            if f <= 0:
                continue
            blit_glow(screen, rect.centerx, rect.centery, max(rect.w, rect.h) * 2.2, (255, 156, 74), int(150 * f), 1.6, additive=True)
            col = mix(self.M["win_dim"], (255, 222, 150), f)
            pygame.draw.rect(screen, col, rect)
            if rect.w > 6:
                for j in range(1, 3):
                    pygame.draw.line(screen, mix(col, (110, 40, 20), 0.6), (rect.x + rect.w * j // 3, rect.y), (rect.x + rect.w * j // 3, rect.bottom - 1))
            # le reflet de la fenêtre allumée, qui tremble sur l'eau
            ry = 2 * self.horizon - rect.centery
            for j in range(4):
                wv = int(rect.w * (0.5 + 0.4 * math.sin(t * 3 + j + rect.x)))
                a = int(110 * f * (1 - j / 4))
                if wv > 0 and a > 0:
                    line = pygame.Surface((wv, 2), pygame.SRCALPHA)
                    line.fill((255, 190, 110, a))
                    screen.blit(line, (rect.centerx - wv // 2, ry - 6 + j * 5))
        lf = max(0.0, min(1.0, p * (n + 1) - n))
        if lf > 0:
            for i, (lx, ly) in enumerate(self.lanterns):
                fl = 0.85 + 0.15 * math.sin(t * 5 + i * 1.7)
                blit_glow(screen, lx, ly, 16 * k + 6, (255, 130, 70), int(200 * lf * fl), 1.8, additive=True)
                pygame.draw.ellipse(screen, mix((120, 50, 40), (255, 150, 90), lf), (lx - int(3 * k), ly - int(4 * k), int(6 * k) + 1, int(8 * k) + 1))
            if lf >= 1:
                sx, sy = self.spire
                blit_glow(screen, sx, sy, 22 * k + 8, (255, 214, 130), int(180 * (0.75 + 0.25 * math.sin(t * 2))), 1.8, additive=True)


# ── Les matières du plateau : pierre, laiton, laque ───────────────────────────
_CACHE = {}


def _hgrad_columns(surf, stops):
    w, h = surf.get_size()
    for x in range(w):
        t = x / max(1, w - 1)
        for i in range(len(stops) - 1):
            if stops[i][0] <= t <= stops[i + 1][0]:
                (t0, c0), (t1, c1) = stops[i], stops[i + 1]
                col = mix(c0, c1, (t - t0) / max(1e-6, t1 - t0))
                break
        else:
            col = stops[-1][1]
        surf.fill(col, (x, 0, 1, h))


def brass_pole(w, h):
    """Tige de laiton cylindrique (mise en cache par taille)."""
    key = ("pole", w, h)
    s = _CACHE.get(key)
    if s is None:
        s = pygame.Surface((w, h), pygame.SRCALPHA)
        body = pygame.Surface((w, h))
        _hgrad_columns(body, [(0, (61, 41, 8)), (0.16, (143, 103, 32)), (0.34, (241, 207, 126)),
                              (0.42, (255, 242, 198)), (0.56, (217, 166, 70)), (0.76, (156, 111, 34)), (1, (79, 54, 13))])
        mask = pygame.Surface((w, h), pygame.SRCALPHA)
        pygame.draw.rect(mask, (255, 255, 255, 255), (0, 0, w, h), border_top_left_radius=w // 2,
                         border_top_right_radius=w // 2)
        s.blit(body, (0, 0))
        s.blit(mask, (0, 0), special_flags=pygame.BLEND_RGBA_MULT)
        _CACHE[key] = s
    return s


def pearl(r):
    """La perle d'or au sommet d'une tige."""
    key = ("pearl", r)
    s = _CACHE.get(key)
    if s is None:
        s = pygame.Surface((r * 2 + 2, r * 2 + 2), pygame.SRCALPHA)
        for i in range(r, 0, -1):
            k = i / r
            pygame.draw.circle(s, (*mix((255, 251, 230), (90, 61, 12), k ** 1.4), 255),
                               (int(r + 1 - (1 - k) * r * 0.25), int(r + 1 - (1 - k) * r * 0.3)), i)
        _CACHE[key] = s
    return s


def lacquer_disk(w, h, color):
    """Disque laqué : ombré sur les bords, brillant en haut, reflet de lune (mis en cache)."""
    key = ("disk", w, h, tuple(color))
    s = _CACHE.get(key)
    if s is None:
        s = pygame.Surface((w, h), pygame.SRCALPHA)
        s.fill((*color, 255))
        # le volume : bords sombres, une lumière douce au tiers gauche
        for x in range(w):
            t = x / max(1, w - 1)
            if t < 0.13:
                col = shade(color, -0.42 * (1 - t / 0.13))
            elif t < 0.32:
                col = shade(color, 0.07 * (t - 0.13) / 0.19)
            elif t < 0.52:
                col = shade(color, 0.07 * (1 - (t - 0.32) / 0.2))
            elif t < 0.85:
                col = color
            else:
                col = shade(color, -0.48 * (t - 0.85) / 0.15)
            s.fill((*col, 255), (x, 0, 1, h))
        # le vernis : clair en haut, sombre en bas
        for y in range(h):
            t = y / max(1, h - 1)
            if t < 0.06:
                a = int(lerp(200, 80, t / 0.06))
                c = (255, 255, 255, a)
            elif t < 0.32:
                c = (255, 255, 255, int(lerp(80, 40, (t - 0.06) / 0.26)))
            elif t < 0.5:
                c = (255, 255, 255, int(lerp(40, 0, (t - 0.32) / 0.18)))
            elif t < 0.68:
                c = (0, 0, 0, int(lerp(0, 30, (t - 0.5) / 0.18)))
            else:
                c = (0, 0, 0, int(lerp(30, 128, (t - 0.68) / 0.32)))
            line = pygame.Surface((w, 1), pygame.SRCALPHA)
            line.fill(c)
            s.blit(line, (0, y))
        # le reflet de la lune sur la laque
        rw, rh = max(4, int(w * 0.28)), max(2, int(h * 0.16))
        refl = pygame.Surface((rw, rh), pygame.SRCALPHA)
        for x in range(rw):
            t = x / max(1, rw - 1)
            a = int(190 * max(0.0, 1 - abs(t - 0.45) / 0.55))
            refl.fill((255, 255, 255, a), (x, 0, 1, rh))
        s.blit(refl, (int(w * 0.13), int(h * 0.14)))
        # la forme de pastille
        mask = pygame.Surface((w, h), pygame.SRCALPHA)
        pygame.draw.rect(mask, (255, 255, 255, 255), (0, 0, w, h), border_radius=h // 2)
        s.blit(mask, (0, 0), special_flags=pygame.BLEND_RGBA_MULT)
        pygame.draw.rect(s, (*shade(color, -0.55), 120), (0, 0, w, h), width=1, border_radius=h // 2)
        _CACHE[key] = s
    return s


def stone_slab(w, h):
    """La dalle de pierre sombre au liseré d'or, sur laquelle reposent les tiges."""
    key = ("slab", w, h)
    s = _CACHE.get(key)
    if s is None:
        s = pygame.Surface((w, h), pygame.SRCALPHA)
        body = vgradient(w, h, [(0, (61, 55, 117)), (0.45, (39, 34, 79)), (1, (20, 17, 48))], alpha=True)
        s.blit(body, (0, 0))
        top = max(3, h // 4)                           # le dessus de la dalle, plus clair
        s.blit(vgradient(w, top, [(0, (86, 78, 150, 255)), (1, (58, 52, 112, 255))], alpha=True), (0, 0))
        side = pygame.Surface((w, h), pygame.SRCALPHA)  # lumière à gauche, ombre à droite
        for x in range(w):
            t = x / max(1, w - 1)
            if t < 0.35:
                side.fill((190, 184, 255, int(40 * (1 - t / 0.35))), (x, 0, 1, h))
            elif t > 0.7:
                side.fill((0, 0, 0, int(77 * (t - 0.7) / 0.3)), (x, 0, 1, h))
        s.blit(side, (0, 0))
        pygame.draw.line(s, (255, 222, 150), (h // 3, 0), (w - h // 3, 0), 2)    # le liseré d'or
        pygame.draw.line(s, (255, 222, 150, 90), (h // 3, top), (w - h // 3, top), 1)
        mask = pygame.Surface((w, h), pygame.SRCALPHA)
        pygame.draw.rect(mask, (255, 255, 255, 255), (0, 0, w, h), border_radius=max(3, h // 5))
        s.blit(mask, (0, 0), special_flags=pygame.BLEND_RGBA_MULT)
        _CACHE[key] = s
    return s


def stone_lantern(hh):
    """Une lanterne de pierre (comme celles de la terrasse de la page)."""
    key = ("lantern", hh)
    s = _CACHE.get(key)
    if s is None:
        w = int(hh * 0.62)
        s = pygame.Surface((w, hh), pygame.SRCALPHA)
        stone, dark = (112, 106, 170), (58, 52, 104)
        cx = w // 2
        pygame.draw.rect(s, dark, (int(cx - w * 0.32), int(hh * 0.9), int(w * 0.64), int(hh * 0.1)), border_radius=2)
        pygame.draw.rect(s, stone, (int(cx - w * 0.11), int(hh * 0.55), int(w * 0.22), int(hh * 0.36)))
        pygame.draw.rect(s, dark, (int(cx - w * 0.3), int(hh * 0.49), int(w * 0.6), int(hh * 0.07)), border_radius=2)
        box = pygame.Rect(int(cx - w * 0.22), int(hh * 0.27), int(w * 0.44), int(hh * 0.22))
        pygame.draw.rect(s, stone, box)
        pygame.draw.rect(s, (255, 214, 140), box.inflate(-max(2, box.w // 3), -max(2, box.h // 3)))
        pygame.draw.polygon(s, stone, [(cx - w * 0.48, hh * 0.28), (cx + w * 0.48, hh * 0.28), (cx + w * 0.2, hh * 0.14), (cx - w * 0.2, hh * 0.14)])
        pygame.draw.circle(s, stone, (cx, int(hh * 0.11)), max(2, int(w * 0.07)))
        _CACHE[key] = s
    return s


def window_icon(size=32):
    """L'icône de la fenêtre : la petite tour d'or sur fond de nuit."""
    s = pygame.Surface((size, size))
    s.fill(NUIT)
    pygame.draw.rect(s, OR_CLAIR, (size // 2 - 1, size // 6, 2, int(size * 0.66)))
    for i, (wk, col) in enumerate(((0.3, OR_CLAIR), (0.5, OR), (0.7, OR_TIGE))):
        w = int(size * wk)
        pygame.draw.rect(s, col, ((size - w) // 2, int(size * (0.36 + i * 0.16)), w, max(2, size // 8)), border_radius=2)
    return s
