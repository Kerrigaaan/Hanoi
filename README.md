# TP Tours de Hanoï

TP interactif : l'élève complète 5 fonctions Python et, à la fin, son programme
joue tout seul aux Tours de Hanoï dans une fenêtre pygame. L'interface (énoncés,
éditeur de code, documentation) est une page web servie en local.

## Lancement

```bash
bash setup.sh                 # crée .venv (python3.11, sinon python3 ≥ 3.8) et installe pygame
source .venv/bin/activate
python tp_hanoi.py
```

Ouvre automatiquement le navigateur sur `http://localhost:5678/tp`.

## Déroulé du TP

5 exercices qui se débloquent dans l'ordre :

1. `is_game_over()` — la partie est-elle terminée ?
2. `is_move_valid()` — ce mouvement respecte-t-il les règles ?
3. `play()` — un bot qui joue automatiquement (algorithme itératif)
4. `play()` strict — la tour doit arriver sur **C** uniquement
5. `play_rec()` — la version récursive

L'éditeur intègre une **coloration syntaxique**, des **numéros de ligne**, des guides
d'indentation et des raccourcis (indentation auto après `:`, `Tab`/`Maj+Tab` sur un bloc,
`Ctrl+/` pour commenter, `Ctrl+Entrée` pour tester). Les erreurs de syntaxe / de nom
sont soulignées en direct et expliquées une à la fois.

### Aide au code

- **▶ Tester** est disponible sur les 5 exercices. Le rapport liste chaque cas testé
  (✅/❌) avec un mini-dessin des poteaux, la valeur attendue et la valeur obtenue.
- Pour `play()` / `play_rec()`, la partie est **simulée sans fenêtre** : liste des
  coups, premier coup interdit, tour arrivée sur B au lieu de C, boucle infinie…
  « Lancer le jeu » reste l'étape qui valide les exercices 3 à 5.
- Les erreurs Python sont **traduites en français** (ligne exacte soulignée dans le
  bon éditeur) : poteau vide (`upper_disk` vaut `None`), `source.num_disks` au lieu
  de `poles[source].num_disks`, `'a'` au lieu de `'A'`, récursion sans cas de base…
- Les `print()` de l'élève s'affichent dans un encadré sous son code (test et jeu).
- Cas **« pour aller plus loin »** (2, 4, 5 disques) : signalés ⚠ mais non bloquants.
- **💡 Indices progressifs** (clé `hints` de chaque exercice) et bouton
  **↺ Code de départ** (annulable avec `Ctrl+Z`).
- Erreurs de **débutant** reconnues : `Return`/`If` avec une majuscule, mots français
  (`si`, `retourne`, `ou`…), `else if`, guillemets typographiques collés, code non
  décalé sous le `def`, code écrit dans le commentaire, `print` au lieu de `return`
  ou de `yield`, ligne `def` modifiée… Le texte collé est nettoyé automatiquement
  (tabulations, guillemets « intelligents », espaces insécables).

### La fenêtre de jeu (pygame)

« Lancer le jeu » ouvre une grande fenêtre redimensionnable, dans le même décor que la
page : la nuit au bord du lac, les pitons dans la brume, la pagode sur son îlot. Le
plateau (dalle de pierre, tiges de laiton, disques laqués) se reflète dans l'eau et se
met à la taille de la fenêtre.

- **Commandes** : `Espace` ou clic = un coup · `Entrée` = lecture automatique ·
  `+` / `−` (ou ↑ / ↓) = vitesse, de 1 à 16 coups par seconde · `R` = recommencer ·
  `S` = son · `F11` = plein écran · molette = zoom · `Échap` = quitter.
- En haut à droite : le numéro du coup, une barre de progression vers le nombre minimal
  de coups, et le dernier coup joué (« A → C »). Les tiges de départ et d'arrivée
  s'éclairent, et le disque se pose avec un petit rebond.
- **Victoire** : les étages de la pagode s'allument un à un et la tour rayonne.
- **Mouvement impossible** : le disque en cause tremble et un message explique pourquoi
  (« le disque n°2 ne peut pas aller sur le disque n°1, qui est plus petit », poteau vide,
  is_game_over() qui ne reconnaît pas la fin…). Les erreurs du code s'affichent dans
  une carte lisible.
- **Sons**, coupés par défaut (`S`) : un bloc de bois à chaque coup, un son grave pour
  un coup refusé, un gong et un carillon à la victoire. Ils sont fabriqués par le
  programme (aucun fichier son) et démarrent allumés si l'ambiance sonore de la page
  l'était.
- **Félicitations** (exercices 4 et 5) : l'aube se lève sur le lac, la tour se
  reconstruit disque après disque, des lanternes célestes montent.
- Les polices sont celles de la page, converties en TTF dans `assets/fonts/` (licence
  OFL). Si elles manquent, le jeu se rabat sur la police système.

### Cas bonus bloquants (option enseignant)

Par défaut, les cas « pour aller plus loin » (2, 4, 5 disques) ne bloquent pas un
exercice. Pour les rendre obligatoires :

- pour tout le TP : `BONUS_BLOQUANTS = True` dans `tp/exercises.py`,
  ou sans toucher au code : `HANOI_BONUS_BLOQUANTS=1 python tp_hanoi.py` ;
- pour un seul exercice : ajouter `"bonus_bloquants": True` à son dictionnaire.

La variable d'environnement est prioritaire, puis la clé de l'exercice, puis la constante.

## L'onglet « Défis Fun »

Débloqué après la réussite de l'exercice 5 — ou via l'onglet **Admin**
(« Espace enseignant ») protégé par un mot de passe, pour le débloquer
même si l'élève n'a pas terminé tous les exercices. Il contient :

- un **Hanoï jouable** à la souris (volet latéral : glisser-déposer, animation,
  résolution automatique, 3 à 10 anneaux) ;
- **5 défis** Hanoï (contre-la-montre, coups comptés, départ aléatoire, 4 poteaux,
  marathon) avec médailles 🥇🥈🥉 ;
- **15 mini-jeux** sans rapport avec Hanoï (devine le nombre, morpion, pendu,
  Snake, 2048, Démineur…), chacun avec son **code Python expliqué** ;
- une **vitrine de trophées** : chaque défi est une vraie médaille (or, argent, bronze) suspendue
  à son ruban, les jeux pas encore joués sont des médailles éteintes, et une médaille gagnée
  depuis la dernière visite brille un moment.

## Progression

La progression (tests réussis, parties gagnées) est persistée **par élève** dans
`progress.json` (identifiant via cookie), donc conservée entre les redémarrages et
au rechargement de la page.

## Mise en scène

- **Le décor de l'accueil** : une nuit au bord d'un lac, à Hanoï. Les pitons calcaires dans
  la brume, la lune et ses nuages, la voie lactée, le lac qui reflète tout (vaguelettes,
  traînée de lune, lumières qui tremblent), la pagode sur son îlot et le pont rouge, une
  barque qui passe, le saule pleureur, les lotus, les lanternes de pierre, les lucioles.
  Tout est peint par `static/decor.js` dans des `<canvas>` (un par plan de profondeur),
  une seule fois au chargement, puis seulement si la largeur de la fenêtre change.
- **Le décor des Défis Fun** : la rivière aux lanternes de Tam Cốc (Ninh Bình), un soir de
  fête. Deux falaises calcaires encadrent la rivière : à gauche une pagode accrochée à la
  paroi et son escalier de lanternes, à droite une grotte éclairée d'où sortent les barques.
  Des lanternes-fleurs dérivent, des lanternes célestes montent, et la guirlande de lanternes
  s'allume une à une à l'arrivée sur l'onglet.
- **Les autres onglets** gardent le même pays en toile de fond, en sourdine : le ciel étoilé
  et deux rangées de pitons dans la brume au bas de l'écran, derrière le contenu. Les cartes,
  les tiroirs et les boutons reprennent les matières du décor (laque, laiton, jade, papier).
- **Le décor suit l'élève** : au début c'est le crépuscule, et la nuit tombe niveau après
  niveau. Chaque niveau réussi allume un étage de la pagode (un éclat de lumière quand on
  revient sur l'accueil) ; aux cinq niveaux, le joyau de la flèche s'illumine.
- **On peut toucher le décor** : un clic sur le lac fait des ronds dans l'eau (et parfois un
  poisson saute), un clic sur la lune lance une étoile filante, une lanterne de la guirlande
  des Défis s'envole quand on la clique.
- **Saisons et météo** : au Tết (fin janvier – février), une branche de pêcher fleurit et des
  pétales tombent ; à la mi-automne (septembre – début octobre), la lune est pleine et dorée,
  une guirlande de lanternes-étoiles est accrochée et des fleurs de papier dérivent sur le lac.
  Chaque visite a sa météo : le plus souvent claire, parfois une pluie fine qui ride l'eau,
  parfois une brume du matin. Pour les voir sans attendre : `/tp?saison=tet`,
  `/tp?saison=miautomne`, `/tp?meteo=pluie`, `/tp?meteo=brume` (et `saison=aucune`, `meteo=clair`).
- **Documentation illustrée** : chaque chapitre a son illustration animée (la lanterne allumée
  ou éteinte des booléens, la barque qui choisit son bras de rivière pour les conditions, le
  compteur qui fait le tour de l'îlot pour les boucles, les cadres emboîtés de la récursion…).
- **Ambiance sonore**, coupée par défaut : le bouton haut-parleur de l'en-tête fait entendre
  l'eau, les grillons et un carillon de temps en temps, un bloc de bois quand on clique et un
  gong quand un niveau est réussi. Tout est synthétisé par le navigateur (aucun fichier son),
  et le choix est mémorisé.
- **Sur téléphone**, la page se met à la largeur de l'écran : la pagode se rapproche et rapetisse
  pour rester visible à droite du plateau, la lune monte dans le coin, la barque passe au loin
  entre les poteaux, le sommaire de la documentation devient une rangée d'étiquettes et le
  Hanoï du volet s'ouvre par un bouton rond.
- **Ouverture** : à la première visite (une fois par session), la lune se lève, la
  pagode s'allume fenêtre par fenêtre et les disques tombent sur les tiges. Un clic ou
  une touche la passe. La scène réagit ensuite à la souris (parallaxe), des lanternes
  montent et une étoile filante passe de temps en temps.
- **Progression** : les niveaux verrouillés sont scellés par un médaillon d'or qui se
  brise quand le niveau précédent est réussi ; le disque gagné s'envole vers la tour de
  l'en-tête avec une traînée dorée, et le chemin du parcours se remplit d'or.
- **Cérémonie finale** : quand les 5 niveaux sont réussis, la nuit s'achève. L'aube se lève
  sur le lac, rose et or, derrière la pagode ; des lanternes célestes montent, des oiseaux
  passent, et la tour se reconstruit au premier plan. On peut la revoir en cliquant la tour
  de l'en-tête.
- Le réglage système « réduire les animations » est respecté : pas d'ouverture, pas de
  lanternes célestes ni de lucioles, lac immobile, pas de pétales, pluie figée, illustrations
  à l'arrêt, cérémonie sans mouvement.

## Structure du projet

```text
hanoi/
├── tp_hanoi.py          # Point d'entrée — serveur HTTP + main()
├── engine/
│   ├── __init__.py      # Classes Pole, Disk, Camera, Stand
│   ├── scene.py         # HanoiScene — fenêtre pygame du jeu (param win_pole)
│   ├── theme.py         # Décor et matières de la fenêtre de jeu (nuit, aube)
│   └── sound.py         # Sons synthétisés de la fenêtre de jeu (touche S)
├── tests/
│   ├── __init__.py      # Vérifications des exos : cas testés + simulation de play()
│   └── test_regressions.py  # Tests pytest de non-régression
├── util.py
├── assets/
│   └── fonts/           # Polices de la fenêtre de jeu (TTF, licence OFL)
├── static/              # Ressources servies via /static/
│   ├── style.css        # Base : header, cartes, éditeur, boutons, onglets
│   ├── style-home.css   # Page d'accueil
│   ├── style-docs.css   # Documentation Python
│   ├── style-fun.css    # Espace enseignant + vitrine des trophées
│   ├── style-polish.css # Responsive + animations
│   ├── style-motion.css # Motion design : tour de progression, états animés
│   ├── style-theme.css  # Thème « temple de nuit » (palette, polices, mise en page)
│   ├── style-spectacle.css # Mise en scène : ouverture, décor qui bouge, sceaux, cérémonie — chargé en dernier
│   ├── app.js           # Onglets, exercices, test/lancement, coloration, admin
│   ├── motion.js        # Motion design : vols de disques, rediffusion, scène d'accueil
│   ├── decor.js         # Décors peints en canvas : accueil, Défis Fun, toile de fond, aube, saisons et météo
│   ├── illustrations.js # Illustrations animées de la documentation (SVG)
│   ├── sound.js         # Ambiance sonore synthétisée (coupée par défaut)
│   ├── spectacle.js     # Mise en scène : ouverture, parallaxe, lanternes, sceaux, cérémonie finale
│   ├── hanoi.js         # Le Hanoï jouable du volet
│   ├── challenges.js    # Défis Hanoï de l'onglet « Défis Fun »
│   ├── minigames.js     # 15 mini-jeux bonus
│   ├── trophies.js      # Vitrine des trophées
│   └── fonts/           # Polices embarquées (Fraunces, Atkinson Hyperlegible, JetBrains Mono — licence OFL)
└── tp/
    ├── __init__.py      # Package tp
    ├── exercises.py     # Liste des 5 exercices (données)
    ├── logic.py         # run_test(), launch_pygame()
    ├── _test_subprocess.py  # Exécuteur isolé d'un test (sous-process + timeout)
    ├── feedback.py      # Messages d'erreur en français clair pour les élèves
    ├── server.py        # Serveur HTTP (Handler, fichiers statiques)
    ├── progress.py      # Persistance de la progression par élève
    ├── celebration.py   # Code pygame de félicitation (injecté)
    └── pages/
        ├── __init__.py  # Réexporte HTML
        ├── tp_page.py   # Charge le template HTML
        └── templates/
            └── tp_page.html  # HTML de la page (référence les fichiers static/)
```

## Tests

```bash
python -m pytest tests/ -q
```

## Modifier le TP

- **Exercices** : éditer `tp/exercises.py` (chaque exercice est un dict : `id`,
  `num`, `title`, `instructions`, `starter`, `checks`, `hints`, `unlock_after`,
  `has_launch` — détail en tête du fichier).
- **Cas testés** : `tests/__init__.py` (une ligne par cas dans chaque `check_…`).
- **Messages d'erreur** : `tp/feedback.py`.
- **Style / scripts** : éditer les fichiers de `static/`. Les couleurs et polices du thème
  sont des variables en tête de `static/style-theme.css` (`--nuit`, `--or`, `--jade`…).
- **Page (Accueil / Documentation / onglets)** : éditer `tp/pages/templates/tp_page.html`.
- **Mot de passe enseignant** (onglet Admin) : constante `ADMIN_PASSWORD` dans `static/app.js`.
- **Écran de félicitation** : éditer `tp/celebration.py`.
- **Fenêtre de jeu** (couleurs, décor, plateau) : `engine/theme.py` ; mise en page,
  commandes et messages : `engine/scene.py`.
