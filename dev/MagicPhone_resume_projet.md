# MagicPhone — Résumé de reprise du projet
*(mis à jour le 2026-12-23)*

Colle ce document dans une nouvelle conversation avec Claude si celle-ci bug.

## Le projet
PWA qui simule un objet (carte, pièce...) apparaissant "derrière" l'écran du téléphone, par-dessus le vrai fond d'écran de l'utilisateur, pour un tour de magie.

## Accès technique
- Dossier : `C:\Users\Martin\Desktop\Card2phone\` — voir README.md pour la structure des fichiers
- Claude Desktop avec connecteur MCP filesystem activé sur ce dossier → lecture/écriture directe des vrais fichiers, mais **pas d'exécution shell** → toujours rappeler à Martin de faire `git add .` / `git commit -m "..."` / `git push` (une commande à la fois, `&&` ne marche pas en PowerShell) après chaque changement
- Appareil de test réel : **iPhone 11**
- Attention aux deux projets : le dossier `SynthesiaGO` (appli de piano) est aussi accessible depuis le connecteur. Toujours faire `cd C:\Users\Martin\Desktop\Card2phone` avant les commandes git de MagicPhone (le 2026-12-12, un `git push` est parti par erreur dans SynthesiaGO : c'étaient seulement ses propres modifications, rien à annuler)
- Règle : jamais de réécriture complète d'un fichier de code — uniquement des modifications ciblées
- Pour les demandes de résumé : l'écrire dans le chat pour copier/coller, sauf si Martin demande explicitement de mettre à jour ce fichier

## Déploiement (branche stable + branche test)
- Deux branches Git : `main` (stable) et `dev` (test), au lieu de dupliquer les fichiers de l'app
- `.github/workflows/deploy.yml` déploie automatiquement chaque branche sur sa propre URL à chaque push, sans jamais avoir à retoucher les réglages GitHub Pages :
    - `main` → `martinleyssene.github.io/Card2phone/` (stable)
    - `dev` → `martinleyssene.github.io/Card2phone/dev/` (test, mode `?debug` activé automatiquement)
- Réglage GitHub Pages à laisser en place une fois pour toutes : Settings → Pages → Branch = `gh-pages` / `(root)`
- Pour promouvoir dev en stable : `git checkout main`, `git merge dev`, `git push origin main`
- Pour repartir propre sur dev après un essai raté : `git checkout dev`, `git reset --hard main`

## Résolu récemment (depuis la dernière grosse session)
- **Parallaxe** (refonte en « effet bille », 2026-12-12 à 12-19 ; validé par Martin, inertie comprise, le 2026-12-19) — tout est dans `js/interactions.js`, réglages en haut des blocs commentés :
    - **Principe** : la carte se comporte comme une bille posée sur le téléphone. L'inclinaison, mesurée par rapport à la position du téléphone à l'apparition (neutre calibré UNE seule fois, jamais au drag), donne une vitesse de glissement. La carte glisse tant que le téléphone reste penché du même côté, reste collée au bord quand on redresse, et ne repart que si on penche de l'autre côté. Ancien modèle abandonné : position proportionnelle à l'angle (la carte remontait dès qu'on redressait un peu)
    - `dragOffsetX/Y` = position de la carte (écart au centre de l'écran) ; un lâcher au doigt y met simplement la position lâchée (plus de décalage qui s'estompe)
    - **Inertie** (`MARBLE_ACCEL_TIME` 0,08 s / `MARBLE_COAST_TIME` 0,45 s / `MARBLE_BRAKE_TIME` 0,2 s) : la carte a sa vitesse propre ; en remettant le téléphone à plat elle garde son élan et s'arrête progressivement. Validée par Martin le 2026-12-19 ; pour ajuster l'élan : `MARBLE_COAST_TIME`
    - **Vitesse** : `MARBLE_RATE` 2,0 ; zone morte `MARBLE_DEADZONE` 0,12 (~1,5°) ; inclinaison plafonnée `MARBLE_MAX_NORM` 2. Selon la taille (`parallaxGains`) : petits objets ou objets dézoomés plus lents (gain min `MIN_SMALL_GAIN` 0,4, référence `SMALL_REFERENCE_HALF` 100 px), gros objets amplifiés jusqu'à ×3 (peu de course). Vitesse validée par Martin (« plutôt bien équilibrées »)
    - **Rebond** au contact d'un bord : fort si la carte arrive vite (jusqu'à `BOUNCE_MAX_PX` 45 px), quasi nul si elle arrive lentement (rien sous `BOUNCE_MIN_SPEED` 60 px/s), puis rebonds de plus en plus petits. Validé par Martin
    - **Pas de lissage de position** : un lissage exponentiel de la position ralentissait la carte à l'approche du bord ; elle suit maintenant directement sa position (rattrapage à vitesse constante `CATCHUP_SPEED` uniquement si la cible est loin, ex. après un lâcher hors écran). Lissage adaptatif du capteur seulement (réactif quand ça bouge vite, doux au repos), en temps réel et non en images/s
    - Seuil de sortie réglable (curseur 50–95 %, défaut 80 %) et vitesse de sortie séparée avec page de test dédiée ; sortie en diagonale (par les coins) possible
- **Mode hors ligne** (2026-10-21, testé : fonctionne) : `sw.js` (service worker, cache « réseau d'abord » avec délai de 3 s, un cache distinct pour la version stable et la version `/dev/`) + `js/offline.js` (enregistrement automatique au lancement, bouton « Préparer » et statut dans Réglages). La liste `ASSETS` de `sw.js` pré-télécharge les fichiers du dépôt ; un fichier absent de la liste est quand même mis en cache après une première ouverture en ligne. Les objets importés et fonds d'écran sont dans `localStorage` (limite ~5 Mo, quelques gros fichiers peuvent dépasser) et marchent déjà hors ligne
- **Déclencheurs multiples** (2026-12-19, testés par Martin : fonctionnent) : `state.triggers` = { déclencheur : id de l'objet associé ou `null` (= objet sélectionné) }, plusieurs actifs en même temps (au moins un), enregistrés dans `mp_triggers` (migration depuis l'ancien `mp_trigger`). Défaut : `tap-center`. Les déclencheurs par toucher marchent sans l'autorisation des capteurs (avant, rien n'était installé sans elle, et le défaut était le shake : on pouvait rester bloqué). Si seul le shake est actif sans autorisation, `tap-center` est ajouté pour ce lancement. Liste « Objet pour chaque déclencheur » sous les boutons (`renderTriggerObjects`, noms d'objets mis via `textContent`) ; `prepareObject`/`objectForTrigger` dans `performance.js`, images préchargées, le zoom au pincement est gardé si c'est le même objet qui réapparaît
- **Sécurité** : faille XSS stockée corrigée dans `objects.js` (`renderObjects()` construisait du HTML par concaténation du nom de fichier importé ; utilise maintenant `img.alt` via le DOM, qui échappe automatiquement)
- **Interface** :
    - "Modèle de téléphone" et "Réglage fin position" regroupés en haut du bloc "Réglages", avec un texte de diagnostic en direct ("Bandeau appliqué : Xpx")
    - Toggle "Capteurs" qui se resynchronise correctement avec la permission réellement accordée (ne restait plus affiché "actif" à tort)
    - Reprise automatique sur le faux fond d'écran après extinction/rallumage de l'écran (drapeau `mp_inPerformance`)
- **Détection modèle de téléphone** : fonctionne techniquement (`env(safe-area-inset-top)`) mais renvoie une valeur différente (48px) de celle calibrée manuellement pour l'iPhone 11 (40px) — pas un bug, juste deux définitions différentes de la hauteur de barre de statut. Recommandation : garder "iPhone 11" sélectionné manuellement plutôt que "Auto" sur cet appareil.

## Ajouté du 2026-12-20 au 2026-12-23 (branche `dev`, validé par Martin le 2026-12-23 : « tout est bon »)
- **Routines** (`js/routines.js`, stockage `mp_routines`, `mp_active_routine`, `mp_sequence`) : le menu « Routines » liste les routines ; toucher un nom ouvre sa page d'édition (création par « + Nouvelle routine »). Une routine = `{ id, name, config }` avec `config` = `{ triggers, sequence, selectedObject, size, speed, exitSpeed, settings }` ; les objets sont retenus par identifiant (pas de copie d'images : limite de ~5 Mo du `localStorage`).
    - **Étapes** `{ id, count, triggers[] }` : chaque étape a son objet, son nombre de répétitions (1 à 99, ou `'trigger'` = « jusqu'à un autre déclencheur ») et ses déclencheurs (plusieurs possibles ; aucun coché = tous). L'ordre ne sert qu'à départager les étapes qui partagent un déclencheur, il n'est pas obligatoire (`nextSequenceObject` dans `performance.js`)
    - **Réglages propres à chaque routine**, modifiables dans sa page : taille, vitesses, seuil de sortie, interrupteurs, zone de déverrouillage. Le fond d'écran et le modèle de téléphone ne sont pas dans la routine
    - La page principale n'a plus de suite d'objets ni de « mode répétition », ni d'objet par déclencheur : le lancement normal affiche l'objet sélectionné pour tous les déclencheurs ; les objets par déclencheur se règlent dans les routines
- **Autorisations des capteurs** : demandées au lancement (avec ou sans routine), juste avant la page « Prêt ». Si elles sont refusées alors que le shake ou le parallaxe sont voulus, la page « Capteurs désactivés » l'explique (« Continuer sans », « Réessayer », « Annuler ») et le tour continue sans. Si le shake est le seul déclencheur, `tap-center` est ajouté automatiquement
- **Page « Prêt »** (réglage « Page « Prêt » avant le tour », activé par défaut) : on tient le téléphone en position de tour, la moyenne des 0,4 dernières secondes devient le zéro fixe du parallaxe pour tout le tour (`readyPose`). Sans elle : zéro = inclinaison à l'apparition (pour le shake, celle d'environ 350 ms avant, `poseBeforeShake`)
- **Verrouillage** (`lockMode`, zone `unlockZone`, défaut coin haut gauche) : tant qu'il est actif, aucun déclencheur ne marche ; toucher la zone de déverrouillage déverrouille sans faire apparaître l'objet, même si la zone est aussi un déclencheur. Repart verrouillé à chaque lancement. Aucun retour sur iPhone (pas de vibration)
- **Swipe entre fonds d'écran façon iOS** (`setupWallpaperSwipe`) : la page suit le doigt, la voisine arrive sur un 2e calque `#wallpaper-next`, fin du geste animée en décélérant. Pas de boucle (résistance au bout de la liste) ; le fondu entre deux fonds a été retiré (Martin ne l'aimait pas)
- **Zoom et position du fond** (`layoutWallpaper`, `mp_wpadjust`) : page de réglage au pinch zoom (un doigt déplace, deux doigts zooment, 0,5× à 4×), enregistrée en proportions de l'écran, valable pour tous les fonds. Les réglages du fond sont regroupés dans la section « Fonds d'écran » (fonds, modèle de téléphone, réglage fin du bandeau, zoom/position)
- **Taille de l'objet au pinch zoom** : plus de curseur ; on pince, « Valider » fait de la taille affichée le nouveau 100 % (`realSize` de l'objet ; pour les objets par défaut, stocké dans `mp_realsizes`)
- **Import d'images fiabilisé** : chaque image est relue dans un canvas puis ré-encodée (PNG si transparence possible, sinon JPEG, 1200 px max) ; image illisible refusée avec message ; refus si stockage plein (`saveToStorage` renvoie maintenant vrai/faux) ; un objet déjà cassé affiche « Image illisible — toucher pour supprimer ». Cause exacte du cadre blanc « ? » non confirmée : Martin a une image que le nouvel import refuse, à retester plus tard (demander le format, d'où elle vient et le message affiché ; piste : HEIC ou format non décodable par le navigateur)
- **Corrections** : grande carte (plus large que l'écran) bloquée à gauche (bornes inversées, maintenant triées) ; ancien objet visible un instant au changement d'objet (on attend l'image, `whenImageReady`, avec préchargement) ; boucles de parallaxe et écouteurs qui s'empilaient à chaque lancement (`stopParallax`) ; petits objets légèrement plus rapides (`SMALL_REFERENCE_HALF` 90, `MIN_SMALL_GAIN` 0,5) ; marge sous la barre d'état sur la page principale
- **Renommer les objets** (2026-12-24) : ligne « Nom » + bouton « Renommer » dans « Objet sélectionné » (40 caractères max) ; pour les objets par défaut, le nom est stocké dans `mp_objnames`. Martin a jugé inutile (et retiré du backlog) le bouton « utiliser ma dernière capture d'écran »
- **Guide d'utilisation** : bouton « i » en haut de la page principale, rectangle centré sur fond flou, 8 pages, « Passer le guide » entre les flèches (`js/guide.js`, texte dans `GUIDE_PAGES`)

## À vérifier / tester par Martin
- Tout ce qui est ci-dessus a été validé par Martin le 2026-12-23. Non confirmé explicitement : la carte rouge plus grande que l'écran
- Promotion `dev` → `main` non faite pour ces ajouts (`git checkout main`, `git merge dev`, `git push origin main`, puis `git checkout dev` ; la branche `dev` est conservée)

## Backlog

**Objets** : retournement au tap, sélection secrète du verso, rotation à deux doigts, taille réelle auto à l'import (aujourd'hui : réglée à la main avec « Valider »)

**Apparition / effets** : 3 modes (fantôme / progressif auto / progressif contrôlé par geste-gyroscope ou souffle-micro), animations d'entrée personnalisables (fondu/glissement/zoom/rotation), effet de brillance, ombre portée

**Son & Haptique** : son personnalisable, retour haptique personnalisé (court/long/double)

**Performance** : faire "rouler" la pièce au lieu de seulement glisser (propositions à faire : pièce de face ou sur la tranche), retour discret au déverrouillage sur iPhone, minuterie discrète, historique des tours

**Sécurité & Comptes** : compte admin + mot de passe, réglages verrouillés pour autres utilisateurs, mode démo

**Favoris & Routine** : système de favoris, recherche et partage des routines (création, nom et édition sont faits)

**Organisation** : catégories d'objets

**Discrétion** : icône d'app personnalisable, fausse fermeture, catégories cachées selon profil

**Aide** : moyen de contact (le guide des fonctionnalités est fait)

**Compatibilité** : test/adaptation Android

**Divers** : le bouton "Réinitialiser les paramètres" (debug) est encore présent, probablement retiré à terme de la version non admin, mais ne pas supprimer le code, il sera peut-être réintégré, potentiellement sous la forme d'un bouton de rechargement de la page ; `script.js.bak` (ancien monolithe) toujours conservé en backup
