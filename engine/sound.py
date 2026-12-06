"""Les sons de la fenêtre de jeu, fabriqués par le programme (aucun fichier son).

Coupés par défaut : la touche S les allume ou les éteint. Ils s'allument d'eux-mêmes si
l'ambiance sonore de la page était allumée au moment de lancer le jeu.
  • « bois »     : un petit bloc de bois, quand un disque se pose ;
  • « refus »    : un son grave, quand un coup est impossible ;
  • « gong »     : un gong, quand la tour est reconstruite ;
  • « carillon » : trois notes, juste après le gong.
Si l'ordinateur n'a pas de carte son, tout reste silencieux, sans erreur.
"""
import math
import random
from array import array

import pygame

RATE = 22050


def _clip16(samples):
    return array("h", (int(max(-1.0, min(1.0, v)) * 30000) for v in samples))


def _wood():
    n, r = int(RATE * 0.11), random.Random(3)
    out, phase = [], 0.0
    for i in range(n):
        t = i / RATE
        f = 520 + 380 * math.exp(-t * 40)              # la note descend vite
        phase += 2 * math.pi * f / RATE
        env = math.exp(-t * 46)
        click = (r.random() * 2 - 1) * math.exp(-t * 260) * 0.5
        out.append((math.sin(phase) * 0.55 + math.sin(phase * 2.7) * 0.12) * env + click)
    return out


def _refusal():
    n = int(RATE * 0.32)
    out, phase = [], 0.0
    for i in range(n):
        t = i / RATE
        f = 196 if t < 0.13 else 147
        phase += 2 * math.pi * f / RATE
        env = math.exp(-((t % 0.16) * 14)) * (1 - t / 0.32)
        out.append(math.sin(phase) * 0.42 * env + math.sin(phase * 0.5) * 0.18 * env)
    return out


def _gong():
    n = int(RATE * 2.4)
    parts = [(1.0, 0.36, 1.6), (2.39, 0.16, 2.2), (4.12, 0.09, 3.2), (5.63, 0.05, 4.0)]
    base = 110.0
    out = [0.0] * n
    for m, g, decay in parts:
        phase = 0.0
        for i in range(n):
            t = i / RATE
            f = base * m * (1 + 0.012 * math.exp(-t * 2.5))   # le métal se détend
            phase += 2 * math.pi * f / RATE
            att = min(1.0, t / 0.012)
            out[i] += math.sin(phase) * g * att * math.exp(-t * decay)
    return out


def _chime():
    n = int(RATE * 1.6)
    out = [0.0] * n
    for k, note in enumerate((1318.5, 1568.0, 2093.0)):
        start = int(RATE * 0.16 * k)
        for i in range(start, n):
            t = (i - start) / RATE
            env = math.exp(-t * 3.2) * min(1.0, t / 0.005)
            out[i] += (math.sin(2 * math.pi * note * t) * 0.16 + math.sin(2 * math.pi * note * 2.76 * t) * 0.04) * env
    return out


class Sounds:
    def __init__(self, on=False):
        self.on = False
        self._ready = None                 # None : pas encore préparés ; False : pas de son possible
        self._sounds = {}
        if on:
            self.toggle()

    def _prepare(self):
        try:
            if pygame.mixer.get_init():
                pygame.mixer.quit()
            pygame.mixer.init(RATE, -16, 1, 512)
            freq, fmt, chans = pygame.mixer.get_init()
            for name, maker in (("bois", _wood), ("refus", _refusal), ("gong", _gong), ("carillon", _chime)):
                pcm = _clip16(maker())
                if chans == 2:
                    st = array("h", bytes(len(pcm) * 4))
                    st[0::2] = pcm
                    st[1::2] = pcm
                    pcm = st
                self._sounds[name] = pygame.mixer.Sound(buffer=pcm.tobytes())
            self._ready = True
        except Exception:
            self._ready = False

    def toggle(self):
        """Allume ou éteint ; renvoie le nouvel état (reste éteint s'il n'y a pas de son)."""
        if not self.on and self._ready is None:
            self._prepare()
        self.on = (not self.on) and bool(self._ready)
        return self.on

    def play(self, name):
        if self.on and self._ready:
            s = self._sounds.get(name)
            if s is not None:
                try:
                    s.play()
                except Exception:
                    pass
