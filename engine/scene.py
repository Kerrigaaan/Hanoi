"""La fenêtre du jeu (pygame) : les Tours de Hanoï au bord du lac, la nuit.

Le décor et les matières viennent de engine/theme.py (les mêmes que la page web), les
sons de engine/sound.py. La logique de partie (coups de l'élève, garde-fous, victoire)
est inchangée : elle est vérifiée par tests/test_regressions.py.

Commandes : Espace ou clic = un coup · Entrée = lecture automatique · + / − = vitesse ·
R = recommencer · S = son · F11 = plein écran · molette = zoom · Échap = quitter.
"""
import math
import time
from typing import Dict, Callable, Tuple, Optional, Iterator

import pygame
from pygame import Color, Surface

from engine import Camera, Pole, Stand, Disk, IllegalMoveError
from engine import theme
from engine.sound import Sounds

MIN_DISK_WIDTH: float = 2.
MAX_DISK_WIDTH: float = 5.
MIN_DISK_HEIGHT: float = 1.
MIN_POLE_WIDTH: float = 1.
MIN_STAND_HEIGHT: float = 1.
MIN_DISK_COUNT: int = 2

# Les couleurs des disques : celles de la tour de l'en-tête de la page
DISK_COLORS = [Color(*c) for c in theme.DISK_RGB]

IsMoveValid = Callable[[Dict[str, Pole], str, str], bool]
IsGameOver  = Callable[[Dict[str, Pole]], bool]
MoveGenerator = Callable[[int, Dict[str, Pole]], Iterator[Tuple[str, str]]]

FONT_SIZE = 32

# Durée (en secondes) du déplacement animé d'un disque d'un poteau à l'autre.
ANIM_DURATION = 0.42
# Lecture automatique : vitesses proposées, en coups par seconde
SPEEDS = (1, 2, 4, 8, 16)


def _smoothstep(t: float) -> float:
    """Interpolation douce (accélère puis ralentit) — rend le mouvement naturel."""
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


class HanoiScene:
    _is_move_valid:   IsMoveValid
    _is_game_over:    IsGameOver
    _move_generator:  MoveGenerator
    _disk_height:     float
    _pole_width:      float
    _stand_height:    float
    _num_disk:        int
    _camera:          Camera
    _poles:           Dict[str, 'Pole']
    _stand:           'Stand'

    def __init__(self, is_move_valid: IsMoveValid,
                 is_game_over: IsGameOver,
                 move_generator: MoveGenerator,
                 disk_height: float = MIN_DISK_HEIGHT, pole_width: float = MIN_POLE_WIDTH,
                 stand_height: float = MIN_STAND_HEIGHT, num_disks: int = MIN_DISK_COUNT,
                 win_pole: Optional[str] = None, label: Optional[str] = None,
                 sound: bool = False, win_hint: Optional[str] = None):
        self._is_move_valid  = is_move_valid
        self._is_game_over   = is_game_over
        self._move_generator = move_generator
        # Si défini (ex. 'C'), la victoire n'est acceptée que si tous les disques
        # sont sur ce poteau — peu importe ce que retourne is_game_over de l'élève.
        self._win_pole       = win_pole
        self._disk_height    = disk_height
        self._pole_width     = pole_width
        self._stand_height   = stand_height
        self._num_disk       = num_disks
        self._camera         = Camera(x=0., y=0., zoom=20.)
        self._label          = label          # ex. « Exercice 3 · Le bot » (en haut à gauche)
        self._win_hint       = win_hint       # ce que fait Échap après la victoire
        self._sound_wanted   = sound
        self._sounds         = None           # créés au lancement de la fenêtre
        # Animation de déplacement en cours (None = aucun disque en mouvement)
        self._anim           = None
        self._anim_dur       = ANIM_DURATION
        # Lecture automatique
        self._auto           = False
        self._speed_i        = 1
        self._auto_wait      = 0.0
        # Effets visuels (tiges en surbrillance, disque qui tremble, victoire)
        self._fx             = None
        self._shake          = None
        self._win_t          = None
        self._last_move      = None
        self._toast          = None
        self._chime_at       = None
        # Mise en page et décor (recalculés quand la fenêtre change de taille)
        self._user_zoom      = 1.0
        self._land           = None
        self._land_size      = None
        self._resize_t       = 0.0
        self._layer          = None
        self._refl           = None
        self._refl_sig       = None
        self._refl_mask      = None
        self._state_seen     = None
        self._state_t        = 0.0
        self._create_objects(num_disks)   # typo corrigée : _create_objetcs → _create_objects
        self._set_camera_y()

    def _set_camera_y(self):
        y_center = (self._stand.height + next(iter(self._poles.values())).height) / 2
        self._camera.y = y_center

    def _create_objects(self, disk_count: int):
        assert disk_count >= MIN_DISK_COUNT
        stand_color = Color(235, 211, 115)
        self._stand = Stand(
            x_center=0,
            y_bottom=0,
            width=4 * MAX_DISK_WIDTH,
            height=self._stand_height,
            color=stand_color,
        )
        pole_names = ['A', 'B', 'C']
        self._poles = dict()
        for i in [-1, 0, 1]:
            self._poles[pole_names[i + 1]] = Pole(
                x_center=i * MAX_DISK_WIDTH,
                y_bottom=self._stand_height,
                width=self._pole_width,
                height=(disk_count + 1) * self._disk_height,
                color=stand_color,
            )
        left_pole = self._poles[pole_names[0]]
        for i in range(disk_count):
            left_pole.add_disk(
                Disk(
                    x_center=0,
                    y_bottom=0,
                    width=MAX_DISK_WIDTH - (MAX_DISK_WIDTH - MIN_DISK_WIDTH) * (i / disk_count),
                    height=self._disk_height,
                    color=DISK_COLORS[i % len(DISK_COLORS)],  # couleur distincte par disque
                )
            )
        # le rang de chaque disque, du plus petit (1) au plus grand : pour les explications
        widths = sorted(d.width for d in left_pole._disks)
        self._rank = {w: i + 1 for i, w in enumerate(widths)}

    # -----------------------------------------------------------------
    # Méthode interne : réinitialise la partie sans recréer la scène
    # -----------------------------------------------------------------
    def _reset_game(self):
        self._create_objects(self._num_disk)
        self._set_camera_y()
        self._fx = self._shake = self._win_t = self._last_move = self._chime_at = None
        self._auto = False

        raw = self._move_generator(self._num_disk, self._poles)

        # Si play() contient juste "pass", raw vaut None → on renvoie un état d'erreur
        if raw is None:
            return {
                'iterator':         iter([]),
                'background_color': Color(40, 0, 0),
                'state':            'error',
                'error_msg':        "Ta fonction play() ne génère aucun mouvement. "
                                    "As-tu bien utilisé 'yield' ?",
                'num_plays':        0,
            }

        try:
            iterator = iter(raw)
        except TypeError:
            return {
                'iterator':         iter([]),
                'background_color': Color(40, 0, 0),
                'state':            'error',
                'error_msg':        "Ta fonction play() doit utiliser 'yield' pour donner des coups.",
                'num_plays':        0,
            }

        return {
            'iterator':         iterator,
            'background_color': Color(16, 14, 43),
            'state':            'playing',
            'num_plays':        0,
        }

    def run(self):
        import sys as _sys
        pygame.init()
        try:
            final_state = self._do_run()
        finally:
            pygame.quit()
        # Seule une vraie victoire (état 'win') vaut exit 0.
        # Tout le reste — mauvais mouvement, erreur, Échap sans gagner — vaut exit 1.
        # Le serveur web utilise ce code pour savoir si le code de l'élève est correct.
        if final_state != 'win':
            _sys.exit(1)

    # -----------------------------------------------------------------
    # La boucle de la fenêtre
    # -----------------------------------------------------------------
    def _open_window(self):
        """Une grande fenêtre redimensionnable (F11 : plein écran)."""
        caption = "Tours de Hanoï" + (f" — {self._label}" if self._label else "")
        pygame.display.set_caption(caption)
        try:
            pygame.display.set_icon(theme.window_icon())
        except Exception:
            pass
        try:
            dw, dh = pygame.display.get_desktop_sizes()[0]
        except Exception:
            dw, dh = 1280, 800
        if dw < 640 or dh < 400:
            dw, dh = 1280, 800
        self._win_size = (min(dw, max(900, int(dw * 0.86))), min(dh, max(560, int(dh * 0.86))))
        self._fullscreen = False
        return pygame.display.set_mode(self._win_size, pygame.RESIZABLE)

    def _toggle_fullscreen(self):
        if self._fullscreen:
            screen = pygame.display.set_mode(self._win_size, pygame.RESIZABLE)
        else:
            self._win_size = pygame.display.get_surface().get_size()
            screen = pygame.display.set_mode((0, 0), pygame.FULLSCREEN)
        self._fullscreen = not self._fullscreen
        self._resize_t = 0.0
        return screen

    def _say(self, msg):
        self._toast = (msg, time.time())

    def _do_run(self):
        screen = self._open_window()
        clock = pygame.time.Clock()
        self._sounds = Sounds(on=self._sound_wanted)
        game = self._reset_game()
        self._anim = None
        t0 = time.time()

        running = True
        while running:
            dt = min(0.1, clock.tick(60) / 1000.0)   # temps écoulé depuis l'image précédente
            now = time.time()
            self._time = now - t0
            want_move = False

            for event in pygame.event.get():
                if event.type == pygame.QUIT:
                    running = False
                elif event.type == pygame.VIDEORESIZE:
                    screen = pygame.display.get_surface()
                    if not self._fullscreen:
                        self._win_size = screen.get_size()
                    self._resize_t = now
                elif event.type == pygame.MOUSEWHEEL:
                    # ZOOM — borné pour éviter un affichage nul ou démesuré
                    self._user_zoom = max(0.5, min(1.8, self._user_zoom * (1.1 ** event.y)))
                elif event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                    want_move = True
                elif event.type == pygame.KEYDOWN:
                    key, ch = event.key, getattr(event, "unicode", "")
                    if key == pygame.K_ESCAPE:
                        running = False
                    elif key == pygame.K_F11:
                        screen = self._toggle_fullscreen()
                    elif key == pygame.K_r:           # R = recommencer à tout moment
                        game = self._reset_game()
                        self._anim = None
                        self._say("Nouvelle partie")
                    elif key == pygame.K_s:
                        on = self._sounds.toggle()
                        self._say("Son allumé" if on else ("Son coupé" if self._sounds._ready is not False
                                                          else "Pas de son sur cet ordinateur"))
                    elif key in (pygame.K_RETURN, pygame.K_KP_ENTER):
                        if game['state'] == 'playing':
                            self._auto = not self._auto
                            self._auto_wait = 0.0
                            self._say(f"Lecture automatique : {self._speed_label()}" if self._auto
                                      else "Lecture automatique en pause")
                    elif key in (pygame.K_KP_PLUS, pygame.K_UP) or ch in ("+", "="):
                        self._speed_i = min(len(SPEEDS) - 1, self._speed_i + 1)
                        self._say(f"Vitesse : {self._speed_label()}")
                    elif key in (pygame.K_KP_MINUS, pygame.K_DOWN) or ch in ("-", "_"):
                        self._speed_i = max(0, self._speed_i - 1)
                        self._say(f"Vitesse : {self._speed_label()}")
                    elif key == pygame.K_SPACE:
                        want_move = True

            # Un coup demandé à la main : la lecture automatique se met en pause
            if want_move:
                self._auto = False
                if game['state'] == 'playing' and self._anim is None:
                    self._anim_dur = ANIM_DURATION
                    self._start_next_move(game)

            # Lecture automatique
            if self._auto and game['state'] == 'playing' and self._anim is None:
                self._auto_wait -= dt
                if self._auto_wait <= 0:
                    speed = SPEEDS[self._speed_i]
                    self._anim_dur = min(ANIM_DURATION, 0.8 / speed)
                    self._start_next_move(game)
                    self._auto_wait = max(0.0, 1.0 / speed - self._anim_dur)
            if game['state'] != 'playing':
                self._auto = False

            # --- Avance l'animation en cours ; à la fin du déplacement, teste la victoire ---
            if self._anim is not None and self._advance_anim(dt):
                self._anim = None
                if self._fx:
                    self._fx['fade'] = 0.0
                self._check_win(game)
            self._tick_effects(dt, now)

            # --- Rendu ---
            self._draw_frame(screen, game)
            pygame.display.flip()

        return game['state']  # 'win', 'wrong move', 'error' ou 'playing' (Échap)

    def _speed_label(self):
        n = SPEEDS[self._speed_i]
        return f"{n} coup par seconde" if n == 1 else f"{n} coups par seconde"

    def _tick_effects(self, dt, now):
        if self._fx and 'fade' in self._fx:
            self._fx['fade'] += dt / 0.7
            if self._fx['fade'] >= 1 and not self._fx.get('bad'):
                self._fx = None
        if self._shake:
            self._shake['t'] += dt
            if self._shake['t'] > 0.75:
                self._shake = None
        if self._win_t is not None:
            self._win_t += dt
        if self._chime_at and now >= self._chime_at:
            self._chime_at = None
            if self._sounds:
                self._sounds.play("carillon")

    # -----------------------------------------------------------------
    # Animation des déplacements de disques
    # -----------------------------------------------------------------
    def _fail_move(self, game, why=None, src=None, dst=None):
        """Bascule en état « mouvement impossible » (récupérable avec R), avec l'explication."""
        game['state']            = 'wrong move'
        game['background_color'] = Color(255, 179, 179)
        game['fail_msg']         = why or "Ce coup ne respecte pas les règles du jeu."
        if src in self._poles and self._poles[src].upper_disk is not None:
            self._shake = {'disk': self._poles[src].upper_disk, 't': 0.0}
        self._fx = {'from': None, 'to': dst if dst in self._poles else None, 'bad': True, 'fade': 0.0}
        if self._sounds:
            self._sounds.play("refus")

    def _set_error(self, game, func_name, exc):
        """Affiche dans la fenêtre l'erreur levée par une fonction de l'élève,
        au lieu de laisser remonter un traceback interne au moteur."""
        game['state']            = 'error'
        game['background_color'] = Color(40, 0, 0)
        game['error_msg']        = (f"Ta fonction {func_name} a provoqué une erreur : "
                                    f"{type(exc).__name__} — {exc}")

    def _why_illegal(self, src, dst):
        """Ce que disent les règles du jeu sur le coup src → dst (None s'il est permis)."""
        ps, pd = self._poles[src], self._poles[dst]
        if ps.num_disks == 0:
            return f"le poteau {src} est vide : il n'y a aucun disque à prendre."
        if src == dst:
            return f"le disque partirait de {src} pour revenir sur {src}."
        if pd.num_disks and pd.upper_disk.width <= ps.upper_disk.width:
            a, b = self._rank.get(ps.upper_disk.width, "?"), self._rank.get(pd.upper_disk.width, "?")
            return f"le disque n°{a} ne peut pas aller sur le disque n°{b}, qui est plus petit."
        return None

    def _tower_done(self):
        targets = (self._win_pole,) if self._win_pole is not None else ('B', 'C')
        return next((p for p in targets if self._poles[p].num_disks == self._num_disk), None)

    def _start_next_move(self, game):
        """Demande le coup suivant au générateur de l'élève et lance son animation."""
        try:
            src, dst = next(game['iterator'])
        except StopIteration:
            # Le générateur est épuisé avant la fin → état d'erreur
            if self._tower_done():
                why = ("La tour est bien reconstruite, mais ton is_game_over() ne l'a pas "
                       "reconnu : la partie n'a pas été déclarée finie. Vérifie-le.")
            else:
                why = ("Ta fonction n'a plus de coups à proposer, alors que la tour n'est pas "
                       "encore reconstruite" + (f" sur {self._win_pole}." if self._win_pole else "."))
            self._fail_move(game, why)
            return
        except Exception as e:
            # play() a planté (ou n'a pas renvoyé un couple de poteaux).
            self._set_error(game, "play()", e)
            return

        # Poteau inexistant (ex. yield ('A', 'Z')) → mouvement impossible, pas un crash.
        if src not in self._poles or dst not in self._poles:
            bad = src if src not in self._poles else dst
            self._fail_move(game, f"Le poteau {bad!r} n'existe pas : les poteaux s'appellent "
                                  f"'A', 'B' et 'C'.", src, dst)
            return

        try:
            valid = self._is_move_valid(self._poles, src, dst)
        except Exception as e:
            self._set_error(game, "is_move_valid()", e)
            return
        if not valid:
            rule = self._why_illegal(src, dst)
            if rule:
                why = f"Ta fonction propose de déplacer un disque de {src} vers {dst}, mais {rule}"
            else:
                why = (f"Ton is_move_valid() refuse le coup de {src} vers {dst}, qui respecte "
                       f"pourtant les règles : vérifie-le.")
            self._fail_move(game, why, src, dst)
            return

        # Garde-fou : même si l'is_move_valid() de l'élève accepte un coup illégal
        # (poteau vide, gros disque sur petit), le moteur le refuse. On rattrape
        # alors IllegalMoveError pour afficher un message clair au lieu d'un crash.
        disk = self._poles[src].upper_disk
        rule = self._why_illegal(src, dst)
        if disk is None:
            self._fail_move(game, f"Déplacer un disque de {src} vers {dst} est impossible : {rule} "
                                  f"Ton is_move_valid() l'a pourtant accepté.", src, dst)
            return
        start = (disk.x_center, disk.y_bottom)
        try:
            self._poles[src].move_upper_disk(self._poles[dst])
        except IllegalMoveError:
            self._fail_move(game, f"Déplacer un disque de {src} vers {dst} est interdit : {rule} "
                                  f"Ton is_move_valid() l'a pourtant accepté.", src, dst)
            return
        end = (disk.x_center, disk.y_bottom)
        game['num_plays'] += 1
        self._last_move = (src, dst)
        self._fx = {'from': src, 'to': dst}

        # Hauteur de survol : au-dessus de la plus haute pile possible
        lift_y = self._stand_height + (self._num_disk + 2) * self._disk_height

        disk.x_center, disk.y_bottom = start   # on replace le disque au départ pour l'animer
        self._anim = {'disk': disk, 'start': start, 'end': end, 'lift_y': lift_y, 't': 0.0,
                      'dur': self._anim_dur}

    def _advance_anim(self, dt: float) -> bool:
        """Fait avancer l'animation d'un cran. Retourne True quand elle est terminée.
        Le disque monte, passe d'une tige à l'autre en arc, tombe, puis rebondit un peu."""
        a = self._anim
        a['t'] += dt / a.get('dur', ANIM_DURATION)
        t = a['t']
        disk = a['disk']
        (sx, sy), (ex, ey), ly = a['start'], a['end'], a['lift_y']
        dh = self._disk_height

        if t >= 1.0:
            disk.x_center, disk.y_bottom = ex, ey
            if self._sounds:
                self._sounds.play("bois")
            return True

        if t < 0.24:                      # 1) le disque monte
            f = _smoothstep(t / 0.24)
            disk.x_center = sx
            disk.y_bottom = sy + (ly - sy) * f
        elif t < 0.64:                    # 2) il passe d'une tige à l'autre, en arc
            f = _smoothstep((t - 0.24) / 0.4)
            disk.x_center = sx + (ex - sx) * f
            disk.y_bottom = ly + 0.45 * dh * math.sin(math.pi * f)
        elif t < 0.88:                    # 3) il tombe sur la tige d'arrivée
            f = (t - 0.64) / 0.24
            disk.x_center = ex
            disk.y_bottom = ly + (ey - ly) * f * f
        else:                             # 4) un petit rebond en se posant
            f = (t - 0.88) / 0.12
            disk.x_center = ex
            disk.y_bottom = ey + 0.16 * dh * math.sin(math.pi * f)
        return False

    def _check_win(self, game):
        """Teste la victoire après un coup (les garde-fous anti-triche sont conservés)."""
        if game['state'] != 'playing':
            return
        # Vérification OBJECTIVE de la victoire, indépendante du is_game_over() de
        # l'élève : la tour complète doit réellement être reconstruite sur un poteau.
        #   • version stricte (ex. 4 et 5) : sur le poteau imposé (C) ;
        #   • version libre (ex. 3)        : sur B ou sur C.
        # Sans ça, un is_game_over() qui renvoie toujours True suffisait à « gagner »
        # après n'importe quels coups légaux.
        if self._win_pole is not None:
            target_poles = (self._win_pole,)
        else:
            target_poles = ('B', 'C')
        tower_complete = any(self._poles[p].num_disks == self._num_disk
                             for p in target_poles)
        # On conserve l'exigence du is_game_over() de l'élève (c'est l'objet des
        # exercices 1 et 4) : il doit reconnaître la fin de partie.
        try:
            over = self._is_game_over(self._poles)
        except Exception as e:
            self._set_error(game, "is_game_over()", e)
            return
        if over and tower_complete:
            game['state']            = 'win'
            game['background_color'] = Color(179, 255, 179)
            self._win_t = 0.0
            if self._sounds:
                self._sounds.play("gong")
                self._chime_at = time.time() + 0.7

    # -----------------------------------------------------------------
    # Mise en page : le plateau à la bonne taille pour la fenêtre
    # -----------------------------------------------------------------
    def _layout(self, screen):
        w, h = screen.get_size()
        now = time.time()
        if self._land is None or ((w, h) != self._land_size and now - self._resize_t > 0.15):
            self._land = theme.Landscape(w, h, "nuit", horizon=0.56, pagoda_x=0.88, pagoda_h=0.22,
                                         keep_clear=(w * 0.3, w * 0.7))
            self._land_size = (w, h)
            self._refl_sig = None
        self._u = max(0.62, min(1.6, min(w / 1600, h / 900)))
        need_w = 4 * MAX_DISK_WIDTH + 2.8                    # la dalle et ses deux lanternes
        need_h = self._stand_height + (self._num_disk + 3.2) * self._disk_height
        zoom = min(w * 0.76 / need_w, h * 0.56 / need_h) * self._user_zoom
        self._camera.zoom = max(4.0, zoom)
        self._camera.x = 0.0
        self._water_y = int(h * 0.80)                       # le bas de la dalle, à fleur d'eau
        self._camera.y = (self._water_y - h / 2) / self._camera.zoom

    def _px(self, x, y):
        cam, scr = self._camera, self._screen_size
        return (int((x - cam.x) * cam.zoom) + scr[0] // 2, int(-(y - cam.y) * cam.zoom) + scr[1] // 2)

    # -----------------------------------------------------------------
    # Rendu
    # -----------------------------------------------------------------
    def _draw_frame(self, screen, game):
        self._screen_size = screen.get_size()
        self._layout(screen)
        land, t = self._land, getattr(self, "_time", 0.0)
        screen.blit(land.surface, (0, 0))
        lit = 0.0 if self._win_t is None else min(1.0, self._win_t / 2.2)
        land.draw_live(screen, t, lit)
        self._render_on(screen, game)
        self._draw_hud(screen, game)

    def _board_rect(self):
        z = self._camera.zoom
        x0, y0 = self._px(-(2 * MAX_DISK_WIDTH + 1.6), self._stand_height + (self._num_disk + 4.4) * self._disk_height)
        x1, y1 = self._px(2 * MAX_DISK_WIDTH + 1.6, 0)
        return pygame.Rect(x0, y0, max(1, x1 - x0), max(1, y1 - y0 + 1))

    def _render_on(self, surface: Surface, game=None):
        """Le plateau : dalle de pierre, lanternes, tiges de laiton, disques laqués,
        avec son reflet dans le lac et ses lumières."""
        z, t = self._camera.zoom, getattr(self, "_time", 0.0)
        br = self._board_rect()
        if self._layer is None or self._layer.get_size() != br.size:
            self._layer = pygame.Surface(br.size, pygame.SRCALPHA)
            self._refl_mask = None
        layer = self._layer
        layer.fill((0, 0, 0, 0))
        ox, oy = -br.x, -br.y

        def P(x, y):
            px, py = self._px(x, y)
            return px + ox, py + oy

        # la dalle
        sx0, sy0 = P(-2 * MAX_DISK_WIDTH, self._stand_height)
        sx1, sy1 = P(2 * MAX_DISK_WIDTH, 0)
        layer.blit(theme.stone_slab(sx1 - sx0, max(4, sy1 - sy0)), (sx0, sy0))
        # les deux lanternes de pierre, aux bouts de la dalle
        lh = max(12, int(1.9 * self._disk_height * z))
        lantern = theme.stone_lantern(lh)
        lantern_pos = []
        for lx in (-(2 * MAX_DISK_WIDTH) + 0.7, 2 * MAX_DISK_WIDTH - 0.7):
            px, py = P(lx, self._stand_height)
            layer.blit(lantern, (px - lantern.get_width() // 2, py - lh + 2))
            lantern_pos.append((px - ox, py - oy - int(lh * 0.62)))
        # ombres de contact au pied de chaque tige
        for pole in self._poles.values():
            foot = max((d.width for d in pole._disks), default=pole.width * 2) * z * 1.1
            px, py = P(pole.x_center, self._stand_height)
            sh = theme.ellipse_glow(foot, max(4, z * 0.5), (0, 0, 0), 150)
            layer.blit(sh, (px - sh.get_width() // 2, py - sh.get_height() // 2))
        # les tiges et leur perle
        pw = max(4, int(self._pole_width * z * 0.42))
        pearl = theme.pearl(max(3, int(pw * 0.8)))
        for pole in self._poles.values():
            px, ptop = P(pole.x_center, pole.y_bottom + pole.height)
            _, pbot = P(pole.x_center, pole.y_bottom)
            layer.blit(theme.brass_pole(pw, pbot - ptop + 2), (px - pw // 2, ptop))
            layer.blit(pearl, (px - pearl.get_width() // 2, ptop - pearl.get_height() // 2))
        # les disques (celui qui tremble est décalé)
        shake_dx = 0.0
        if self._shake:
            k = self._shake['t']
            shake_dx = math.sin(k * 42) * 0.16 * (1 - k / 0.75)
        for pole in self._poles.values():
            for disk in pole._disks:
                if self._anim and disk is self._anim['disk']:
                    continue
                self._draw_disk(layer, disk, P, shake_dx if self._shake and disk is self._shake['disk'] else 0.0)
        flying = self._anim['disk'] if self._anim else None
        if flying is not None:                           # le disque en vol passe devant les tiges
            self._draw_disk(layer, flying, P, 0.0)

        # 1) le reflet du plateau dans le lac
        self._draw_reflection(surface, layer, br, t)
        # 2) les lumières derrière le plateau (halos des tiges, lueur des lanternes sur l'eau)
        for lx, ly in lantern_pos:
            theme.blit_glow(surface, lx, self._water_y + int(z * 0.4), z * 2.4, (255, 150, 80), 70, 1.6, additive=True)
        self._draw_halos(surface, game, z)
        # 3) le plateau lui-même
        surface.blit(layer, br.topleft)
        # 4) la flamme des lanternes, qui vacille
        for i, (lx, ly) in enumerate(lantern_pos):
            fl = 0.85 + 0.15 * math.sin(t * 7 + i * 2.1) * math.sin(t * 3.1 + i)
            theme.blit_glow(surface, lx, ly, z * 1.3, (255, 170, 90), int(210 * fl), 1.8, additive=True)

    def _draw_disk(self, layer, disk, P, dx=0.0):
        x0, y0 = P(disk.x_center - disk.width / 2 + dx, disk.y_bottom + disk.height)
        x1, y1 = P(disk.x_center + disk.width / 2 + dx, disk.y_bottom)
        w, h = max(4, x1 - x0), max(4, y1 - y0 - 1)
        col = (disk.color.r, disk.color.g, disk.color.b)
        halo = theme.ellipse_glow(w * 1.25, h * 2.2, col, 70)       # la couleur qui rayonne un peu
        layer.blit(halo, (x0 + w // 2 - halo.get_width() // 2, y0 + h // 2 - halo.get_height() // 2))
        layer.blit(theme.lacquer_disk(w, h, col), (x0, y0))

    def _draw_reflection(self, surface, layer, br, t):
        """Le plateau renversé sous la dalle, qui ondule sur l'eau."""
        sig = (layer.get_size(), tuple((round(d.x_center, 3), round(d.y_bottom, 3))
                                       for p in self._poles.values() for d in p._disks),
               self._shake is not None and round(self._shake['t'], 2))
        if sig != self._refl_sig:
            flip = pygame.transform.flip(layer, False, True)
            if self._refl_mask is None or self._refl_mask.get_size() != flip.get_size():
                w, h = flip.get_size()
                self._refl_mask = theme.vgradient(w, h, [(0, (150, 140, 210, 120)), (0.45, (120, 110, 190, 40)),
                                                          (0.75, (100, 90, 170, 0)), (1, (100, 90, 170, 0))], alpha=True)
            flip.blit(self._refl_mask, (0, 0), special_flags=pygame.BLEND_RGBA_MULT)
            self._refl, self._refl_sig = flip, sig
        flip = self._refl
        h = min(flip.get_height(), surface.get_height() - self._water_y)
        y = 0
        while y < h:
            band = 2 if y < 60 else 3
            dx = int(math.sin(y * 0.32 + t * 2.4) * (1 + y * 0.035))
            surface.blit(flip, (br.x + dx, self._water_y + y), (0, y, flip.get_width(), band))
            y += band

    def _draw_halos(self, surface, game, z):
        """Les tiges de départ et d'arrivée s'éclairent ; la tour gagnante rayonne."""
        fx = self._fx
        if fx:
            fade = 1.0 - min(1.0, fx.get('fade', 0.0)) if not fx.get('bad') else 1.0
            for name, col in ((fx.get('from'), (130, 160, 255)), (fx.get('to'), (255, 196, 90) if not fx.get('bad') else (255, 90, 90))):
                if name and fade > 0:
                    pole = self._poles[name]
                    px, pb = self._px(pole.x_center, pole.y_bottom)
                    _, pt = self._px(pole.x_center, pole.y_bottom + pole.height)
                    a = int(150 * fade * (0.8 + 0.2 * math.sin(self._time * 8)) if fx.get('bad') else 150 * fade)
                    col_glow = theme.ellipse_glow(z * 1.6, (pb - pt) * 1.25, col, a, additive=True)
                    surface.blit(col_glow, (px - col_glow.get_width() // 2, (pt + pb) // 2 - col_glow.get_height() // 2),
                                 special_flags=pygame.BLEND_RGB_ADD)
                    base = theme.ellipse_glow(z * 5.5, z * 1.3, col, a, additive=True)
                    surface.blit(base, (px - base.get_width() // 2, pb - base.get_height() // 2),
                                 special_flags=pygame.BLEND_RGB_ADD)
        if self._win_t is not None:
            name = self._tower_done()
            if name:
                pole = self._poles[name]
                px, pb = self._px(pole.x_center, pole.y_bottom)
                _, pt = self._px(pole.x_center, pole.y_bottom + self._num_disk * self._disk_height)
                pulse = 0.75 + 0.25 * math.sin(self._win_t * 3)
                k = min(1.0, self._win_t / 0.6)
                g = theme.ellipse_glow(z * 7.5, (pb - pt) * 2.6 + z * 2, (255, 200, 110), int(170 * k * pulse), additive=True)
                surface.blit(g, (px - g.get_width() // 2, (pt + pb) // 2 - g.get_height() // 2), special_flags=pygame.BLEND_RGB_ADD)

    # -----------------------------------------------------------------
    # L'interface : titre, compteur, messages, aide
    # -----------------------------------------------------------------
    def _draw_hud(self, surface, game):
        w, h = surface.get_size()
        u = self._u
        state = game['state']
        if state != self._state_seen:
            self._state_seen, self._state_t = state, time.time()
        appear = min(1.0, (time.time() - self._state_t) / 0.3)

        # le titre, en haut à gauche (comme l'en-tête de la page)
        x, y = int(26 * u), int(22 * u)
        theme.tower_icon(surface, x, y + int(6 * u), int(26 * u))
        tr = theme.text(surface, "Tours de Hanoï", theme.font("titre", 30 * u), theme.IVOIRE, (x + int(40 * u), y))
        if self._label:
            theme.text(surface, self._label, theme.font("texte", 17 * u), theme.BRUME, (tr.x, tr.bottom + int(2 * u)))

        self._draw_counter(surface, game, u)
        if state == 'win':
            self._draw_win_card(surface, game, u, appear)
        elif state == 'wrong move':
            self._draw_fail_card(surface, game, u, appear)
        self._draw_help(surface, u)
        self._draw_toast(surface, u)
        if state == 'error':
            self._draw_error_card(surface, game.get('error_msg', 'Erreur inconnue.'), u, appear)

    def _draw_counter(self, surface, game, u):
        w = surface.get_width()
        n, opt = game['num_plays'], 2 ** self._num_disk - 1
        pw, ph = int(330 * u), int(128 * u)
        x, y = w - pw - int(24 * u), int(20 * u)
        theme.panel(surface, (x, y, pw, ph))
        pad = int(18 * u)
        big = theme.font("titre", 40 * u)
        r = theme.text(surface, f"Coup {n}", big, theme.IVOIRE, (x + pad, y + int(8 * u)))
        sub = f"sur {opt} au minimum" if n <= opt else f"{n - opt} de plus que le minimum ({opt})"
        theme.text(surface, sub, theme.font("texte", 16 * u), theme.BRUME if n <= opt else theme.CORAIL,
                   (r.right + int(10 * u), r.bottom - int(10 * u)), anchor="bottomleft")
        # la barre de progression
        bx, by, bw, bh = x + pad, r.bottom + int(6 * u), pw - 2 * pad, max(4, int(8 * u))
        pygame.draw.rect(surface, theme.BORD, (bx, by, bw, bh), border_radius=bh // 2)
        f = min(1.0, n / opt) if opt else 1.0
        if f > 0:
            col = theme.OR if n <= opt else (255, 150, 110)
            pygame.draw.rect(surface, col, (bx, by, max(bh, int(bw * f)), bh), border_radius=bh // 2)
            pygame.draw.rect(surface, theme.OR_CLAIR, (bx + 2, by + 1, max(2, int(bw * f) - 4), max(1, bh // 3)), border_radius=bh // 2)
        # le dernier coup : A ⟶ C
        ly = by + bh + int(14 * u)
        small = theme.font("texte", 16 * u)
        if self._last_move:
            s, d = self._last_move
            lr = theme.text(surface, "Dernier coup :", small, theme.BRUME, (bx, ly))
            gf = theme.font("gras", 19 * u)
            a = theme.text(surface, s, gf, theme.OR_CLAIR, (lr.right + int(10 * u), lr.centery), anchor="midleft")
            ax0 = a.right + int(8 * u)
            theme.arrow(surface, ax0, a.centery, ax0 + int(30 * u), theme.OR_CLAIR, max(2, int(2.4 * u)))
            theme.text(surface, d, gf, theme.OR_CLAIR, (ax0 + int(38 * u), a.centery), anchor="midleft")
        elif game['state'] == 'playing':
            theme.text(surface, "Espace pour jouer le premier coup", small, theme.BRUME, (bx, ly))
        # la lecture automatique
        if self._auto:
            bx2, by2 = x, y + ph + int(10 * u)
            bw2, bh2 = pw, int(40 * u)
            theme.panel(surface, (bx2, by2, bw2, bh2), fill=(40, 34, 96, 225), border=theme.OR, radius=bh2 // 2)
            cx, cy = bx2 + int(24 * u), by2 + bh2 // 2
            s = int(8 * u)
            pygame.draw.polygon(surface, theme.OR, [(cx - s * 0.6, cy - s), (cx - s * 0.6, cy + s), (cx + s, cy)])
            theme.text(surface, f"Lecture auto · {self._speed_label()}", theme.font("texte", 16 * u), theme.IVOIRE,
                       (cx + int(18 * u), cy), anchor="midleft")

    def _card(self, surface, u, title, title_col, lines, keys, border, appear, top=None):
        w, h = surface.get_size()
        cw = min(int(760 * u), int(w * 0.9))
        tf, lf = theme.font("titre", 34 * u), theme.font("texte", 20 * u)
        wrapped = []
        for line in lines:
            wrapped += theme.wrap(line, lf, cw - int(60 * u))
        lh = lf.get_linesize()
        ch = int(34 * u) + tf.get_linesize() + int(10 * u) + lh * len(wrapped) + int(22 * u) + int(34 * u) + int(26 * u)
        x = (w - cw) // 2
        y = int(top if top is not None else h * 0.15) - int((1 - appear) * 14 * u)
        card = pygame.Surface((cw, ch), pygame.SRCALPHA)
        theme.panel(card, (0, 0, cw, ch), fill=(24, 20, 64, 236), border=border, radius=int(20 * u))
        cy = int(30 * u)
        r = theme.text(card, title, tf, title_col, (cw // 2, cy), anchor="midtop")
        cy = r.bottom + int(10 * u)
        for line in wrapped:
            theme.text(card, line, lf, theme.IVOIRE, (cw // 2, cy), anchor="midtop")
            cy += lh
        cy += int(18 * u)
        self._keys_row(card, keys, cw // 2, cy, u, center=True)
        card.set_alpha(int(255 * appear))
        surface.blit(card, (x, y))

    def _keys_row(self, surface, keys, x, y, u, center=False):
        kf, lf, kh = theme.font("gras", 15 * u), theme.font("texte", 16 * u), int(30 * u)
        gap = int(22 * u)
        widths = []
        for caps, label in keys:
            wsum = sum(max(kh, kf.size(c)[0] + kh // 2 + 6) + int(4 * u) for c in caps)
            widths.append(wsum + int(6 * u) + lf.size(label)[0])
        total = sum(widths) + gap * (len(keys) - 1)
        cx = x - total // 2 if center else x
        for (caps, label), ww in zip(keys, widths):
            for c in caps:
                cx += theme.keycap(surface, c, kf, cx, y, kh) + int(4 * u)
            r = theme.text(surface, label, lf, theme.BRUME, (cx + int(4 * u), y + kh // 2), anchor="midleft", shadow=False)
            cx = r.right + gap
        return total

    def _draw_win_card(self, surface, game, u, appear):
        n, opt = game['num_plays'], 2 ** self._num_disk - 1
        where = self._tower_done() or "C"
        line = (f"Sur {where} en {n} coups : c'est le minimum possible." if n == opt
                else f"Sur {where} en {n} coups (le minimum est {opt}).")
        self._card(surface, u, "Bravo, la tour est reconstruite !", theme.OR_CLAIR, [line],
                   [(["R"], "rejouer"), (["Échap"], self._win_hint or "revenir au TP")], theme.OR, appear)

    def _draw_fail_card(self, surface, game, u, appear):
        self._card(surface, u, "Mouvement impossible", theme.CORAIL,
                   [game.get('fail_msg', "Ce coup ne respecte pas les règles du jeu.")],
                   [(["R"], "recommencer"), (["Échap"], "revenir au TP")], theme.CORAIL, appear)

    def _draw_error_card(self, surface, message, u, appear):
        w, h = surface.get_size()
        veil = pygame.Surface((w, h), pygame.SRCALPHA)
        veil.fill((6, 4, 20, int(160 * appear)))
        surface.blit(veil, (0, 0))
        cw = min(int(820 * u), int(w * 0.92))
        tf, lf, hf = theme.font("titre", 34 * u), theme.font("texte", 20 * u), theme.font("texte", 17 * u)
        lines = theme.wrap(message, lf, cw - int(70 * u))[:7]
        hint = theme.wrap("Corrige ton code dans la page, puis clique à nouveau sur « Lancer le jeu ».", hf, cw - int(70 * u))
        ch = int(40 * u) + tf.get_linesize() + int(16 * u) + lf.get_linesize() * len(lines) + int(18 * u) \
            + hf.get_linesize() * len(hint) + int(24 * u) + int(30 * u) + int(30 * u)
        x, y = (w - cw) // 2, (h - ch) // 2 - int((1 - appear) * 14 * u)
        card = pygame.Surface((cw, ch), pygame.SRCALPHA)
        theme.panel(card, (0, 0, cw, ch), fill=(30, 18, 56, 245), border=theme.CORAIL, radius=int(20 * u))
        title = "Erreur dans ton code"
        tw = tf.size(title)[0]
        ix = (cw - tw) // 2 - int(26 * u)
        theme.warning_icon(card, ix, int(40 * u) + tf.get_linesize() // 2, int(34 * u))
        r = theme.text(card, title, tf, theme.CORAIL, (ix + int(28 * u), int(40 * u)))
        cy = r.bottom + int(16 * u)
        for line in lines:
            theme.text(card, line, lf, theme.IVOIRE, (int(35 * u), cy))
            cy += lf.get_linesize()
        cy += int(18 * u)
        for line in hint:
            theme.text(card, line, hf, theme.BRUME, (int(35 * u), cy), shadow=False)
            cy += hf.get_linesize()
        cy += int(20 * u)
        self._keys_row(card, [(["Échap"], "fermer la fenêtre")], int(35 * u), cy, u)
        card.set_alpha(int(255 * appear))
        surface.blit(card, (x, y))

    def _show_error(self, screen: Surface, font, message: str):
        """(Compatibilité) affiche la carte d'erreur."""
        self._u = getattr(self, "_u", 1.0)
        self._draw_error_card(screen, message, self._u, 1.0)

    def _draw_help(self, surface, u):
        w, h = surface.get_size()
        son = "son allumé" if (self._sounds and self._sounds.on) else "son coupé"
        items = [(["Espace"], "un coup"), (["Entrée"], "lecture auto"), (["+", "−"], "vitesse"),
                 (["R"], "recommencer"), (["S"], son), (["F11"], "plein écran"), (["Échap"], "quitter")]
        drop = [5, 4, 2]                        # ce qu'on enlève si la fenêtre est étroite
        kf, lf, kh = theme.font("gras", 15 * u), theme.font("texte", 16 * u), int(30 * u)

        def width(its):
            tot = 0
            for caps, label in its:
                tot += sum(max(kh, kf.size(c)[0] + kh // 2 + 6) + int(4 * u) for c in caps) + int(6 * u) + lf.size(label)[0]
            return tot + int(22 * u) * (len(its) - 1)
        while width(items) > w * 0.94 - 40 * u and drop:
            items.pop(drop.pop(0))
        tw = width(items)
        pad = int(18 * u)
        bx, by = (w - tw) // 2 - pad, h - kh - int(34 * u)
        theme.panel(surface, (bx, by - int(8 * u), tw + 2 * pad, kh + int(16 * u)), fill=(18, 15, 48, 200),
                    border=(74, 65, 148, 160), radius=int(16 * u), top_light=False)
        self._keys_row(surface, items, w // 2, by, u, center=True)

    def _draw_toast(self, surface, u):
        if not self._toast:
            return
        msg, t0 = self._toast
        age = time.time() - t0
        if age > 1.6:
            self._toast = None
            return
        a = min(1.0, age / 0.15) * min(1.0, (1.6 - age) / 0.4)
        w, h = surface.get_size()
        f = theme.font("gras", 18 * u)
        tw, th = f.size(msg)
        pw, ph = tw + int(40 * u), th + int(18 * u)
        box = pygame.Surface((pw, ph), pygame.SRCALPHA)
        theme.panel(box, (0, 0, pw, ph), fill=(40, 34, 96, 235), border=theme.OR, radius=ph // 2)
        theme.text(box, msg, f, theme.IVOIRE, (pw // 2, ph // 2), anchor="center", shadow=False)
        box.set_alpha(int(255 * a))
        surface.blit(box, ((w - pw) // 2, h - int(30 * u) * 2 - ph - int(40 * u)))
