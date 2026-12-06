# ── Écran de félicitations, injecté dans le script pygame (exercices 4 et 5) ──
# L'aube se lève sur le lac, comme la cérémonie de la page : ciel rose et or, pitons,
# pagode allumée, lanternes célestes qui montent, oiseaux, et la tour qui se reconstruit
# disque après disque au premier plan. Le décor vient de engine/theme.py.
_CELEBRATION_CODE = '''
def _show_celebration(ex_id):
    import math as _m
    import random as _r
    import pygame
    from engine import theme as _t

    textes = {
        "ex4": ("Exercice 4 réussi !",
                "Ta tour arrive sur C à tous les coups, quel que soit le nombre de disques."),
        "ex5": ("Le TP est terminé !",
                "Exercice 5 réussi : la récursion n'a plus de secret pour toi."),
    }
    titre, sous_titre = textes.get(ex_id, ("Bravo !", "La tour est reconstruite."))

    pygame.init()
    pygame.display.set_caption("Tours de Hanoï — " + titre)
    try:
        pygame.display.set_icon(_t.window_icon())
    except Exception:
        pass
    try:
        dw, dh = pygame.display.get_desktop_sizes()[0]
    except Exception:
        dw, dh = 1280, 800
    if dw < 640 or dh < 400:
        dw, dh = 1280, 800
    screen = pygame.display.set_mode((min(dw, max(900, int(dw * 0.86))), min(dh, max(560, int(dh * 0.86)))),
                                     pygame.RESIZABLE)
    clock = pygame.time.Clock()
    rnd = _r.Random(5)
    land, land_size = None, None
    n_disks = 5
    lanternes, oiseaux = [], []
    t, apparu = 0.0, None

    def nouvelle_lanterne(W, H, partout=False):
        return {"x": rnd.uniform(0.05, 0.95) * W,
                "y": rnd.uniform(0.3, 1.0) * H if partout else H * rnd.uniform(0.62, 0.9),
                "v": rnd.uniform(18, 42) * (H / 900), "k": rnd.uniform(0.55, 1.15),
                "ph": rnd.uniform(0, 6.28), "sw": rnd.uniform(8, 22)}

    def lanterne(surf, x, y, k, u, fl):
        w, h = int(14 * k * u), int(19 * k * u)
        _t.blit_glow(surf, x, y, 34 * k * u, (255, 150, 70), int(170 * fl), 1.7, additive=True)
        body = pygame.Rect(int(x - w / 2), int(y - h / 2), max(3, w), max(4, h))
        pygame.draw.rect(surf, (236, 120, 64), body, border_radius=max(2, w // 3))
        pygame.draw.rect(surf, (255, 214, 140), body.inflate(-max(2, w // 2), -max(2, h // 2)),
                         border_radius=max(1, w // 4))
        pygame.draw.line(surf, (120, 50, 30), (body.x + 1, body.bottom - 1), (body.right - 2, body.bottom - 1), 1)

    def oiseau(surf, x, y, s, ph):
        a = _m.sin(ph) * 0.7
        pts = [(x - s, y - s * a), (x - s * 0.35, y - s * 0.1), (x, y + s * 0.12),
               (x + s * 0.35, y - s * 0.1), (x + s, y - s * a)]
        pygame.draw.lines(surf, (70, 40, 80), False, pts, max(1, int(s / 7)))

    running = True
    while running:
        dt = min(0.1, clock.tick(60) / 1000.0)
        t += dt
        for ev in pygame.event.get():
            if ev.type == pygame.QUIT:
                running = False
            elif ev.type in (pygame.KEYDOWN, pygame.MOUSEBUTTONDOWN) and t > 1.2:
                running = False
        screen = pygame.display.get_surface()
        W, H = screen.get_size()
        u = max(0.62, min(1.6, min(W / 1600, H / 900)))
        if land is None or land_size != (W, H):
            land = _t.Landscape(W, H, "aube", horizon=0.6, orb=(0.22, 0.4), pagoda_x=0.86, pagoda_h=0.24,
                                keep_clear=(W * 0.22, W * 0.78))
            land_size = (W, H)
            lanternes = [nouvelle_lanterne(W, H, True) for _ in range(26 if ex_id == "ex5" else 18)]
            oiseaux = [{"x": -rnd.uniform(0, W * 0.6), "y": H * rnd.uniform(0.18, 0.34),
                        "v": rnd.uniform(50, 90) * u, "s": rnd.uniform(7, 12) * u, "ph": rnd.uniform(0, 6)}
                       for _ in range(6)]
        screen.blit(land.surface, (0, 0))
        land.draw_live(screen, t, lit=min(1.0, t / 2.0))

        # les oiseaux traversent le ciel
        for o in oiseaux:
            o["x"] += o["v"] * dt
            o["ph"] += dt * 7
            if o["x"] > W + 40:
                o["x"], o["y"] = -rnd.uniform(40, 400), H * rnd.uniform(0.16, 0.34)
            oiseau(screen, o["x"], o["y"] + _m.sin(o["ph"] * 0.3) * 6, o["s"], o["ph"])

        # les lanternes célestes montent
        for L in lanternes:
            L["y"] -= L["v"] * dt
            L["ph"] += dt
            if L["y"] < -40:
                L.update(nouvelle_lanterne(W, H))
                L["y"] = H * rnd.uniform(0.66, 0.95)
            fl = 0.85 + 0.15 * _m.sin(t * 6 + L["ph"] * 3)
            lanterne(screen, L["x"] + _m.sin(L["ph"] * 0.8) * L["sw"], L["y"], L["k"], u, fl)

        # la tour qui se reconstruit, au premier plan
        cx, base = W // 2, int(H * 0.86)
        dh_px = max(10, int(H * 0.042))
        slab_w, slab_h = int(min(W * 0.42, 620 * u)), max(8, int(dh_px * 0.7))
        _t.blit_glow(screen, cx, base, slab_w * 0.7, (255, 170, 90), 90, 1.6, additive=True)
        screen.blit(_t.stone_slab(slab_w, slab_h), (cx - slab_w // 2, base))
        pw = max(4, int(dh_px * 0.32))
        ph = dh_px * (n_disks + 1)
        screen.blit(_t.brass_pole(pw, ph), (cx - pw // 2, base - ph))
        perle = _t.pearl(max(3, int(pw * 0.8)))
        screen.blit(perle, (cx - perle.get_width() // 2, base - ph - perle.get_height() // 2))
        for i in range(n_disks):
            t0 = 0.5 + i * 0.32
            if t < t0:
                break
            f = min(1.0, (t - t0) / 0.45)
            y_end = base - (i + 1) * dh_px
            y = (y_end - H * 0.55 * (1 - f) ** 2) if f < 1 else y_end
            if 1 <= (t - t0) / 0.45 < 1.35:                 # un petit rebond
                y -= dh_px * 0.18 * _m.sin(_m.pi * ((t - t0) / 0.45 - 1) / 0.35)
            w = int(slab_w * (0.86 - 0.13 * i))
            col = _t.DISK_RGB[i % len(_t.DISK_RGB)]
            halo = _t.ellipse_glow(w * 1.25, dh_px * 2.2, col, 80)
            screen.blit(halo, (cx - halo.get_width() // 2, int(y) + dh_px // 2 - halo.get_height() // 2))
            screen.blit(_t.lacquer_disk(w, dh_px - 1, col), (cx - w // 2, int(y)))
        if t > 0.5 + n_disks * 0.32 + 0.5:                  # la tour complète rayonne
            k = min(1.0, (t - (0.5 + n_disks * 0.32 + 0.5)) / 0.8) * (0.8 + 0.2 * _m.sin(t * 3))
            g = _t.ellipse_glow(slab_w * 1.3, dh_px * n_disks * 2.6, (255, 200, 110), int(140 * k), additive=True)
            screen.blit(g, (cx - g.get_width() // 2, base - dh_px * n_disks // 2 - g.get_height() // 2),
                        special_flags=pygame.BLEND_RGB_ADD)

        # les textes
        a_titre = min(1.0, max(0.0, (t - 0.3) / 0.8))
        if a_titre > 0:
            tf = _t.font("titre", 64 * u)
            ty = int(H * 0.12) + int((1 - a_titre) * 16 * u)
            _t.blit_glow(screen, W // 2, ty + tf.get_height() // 2, tf.get_height() * 2.4, (255, 190, 110),
                         int(110 * a_titre), 1.8, additive=True)
            _t.text(screen, titre, tf, _t.IVOIRE, (W // 2, ty), anchor="midtop", alpha=int(255 * a_titre))
            sf = _t.font("texte", 24 * u)
            lignes = _t.wrap(sous_titre, sf, int(W * 0.8))
            yy = ty + tf.get_linesize() + int(6 * u)
            for ligne in lignes:
                _t.text(screen, ligne, sf, (255, 240, 226), (W // 2, yy), anchor="midtop", alpha=int(255 * a_titre),
                        halo=True)
                yy += sf.get_linesize()
        if t > 2.6:
            a = int(255 * min(1.0, (t - 2.6) / 0.6) * (0.7 + 0.3 * _m.sin(t * 2.5)))
            _t.text(screen, "Appuie sur une touche pour continuer", _t.font("texte", 18 * u), (255, 236, 220),
                    (W // 2, H - int(26 * u)), anchor="midbottom", alpha=a, halo=True)
        pygame.display.flip()
    pygame.quit()
'''
