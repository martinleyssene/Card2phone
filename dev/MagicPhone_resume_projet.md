# MagicPhone — Résumé de reprise du projet
*(mis à jour le 2026-12-19)*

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

## À vérifier / tester par Martin
- Tout ce qui a été fait jusqu'ici est testé et validé par Martin (parallaxe en effet bille avec inertie et rebond, déclencheurs multiples, mode hors ligne), sauf nouveau souci signalé
- En cours (2026-12-19) : promouvoir `dev` en stable (`git checkout main`, `git merge dev`, `git push origin main`, puis `git checkout dev` pour continuer ; la branche `dev` est conservée)

## Backlog

**Objets** : nommer/renommer les objets, retournement au tap, sélection secrète du verso, rotation à deux doigts, taille réelle auto à l'import

**Apparition / effets** : 3 modes (fantôme / progressif auto / progressif contrôlé par geste-gyroscope ou souffle-micro), animations d'entrée personnalisables (fondu/glissement/zoom/rotation), effet de brillance, ombre portée

**Interface** : transition fluide style iOS entre fonds d'écran (swipe actuel = changement brut), bouton "utiliser ma dernière capture d'écran" pour le fond d'écran (pas d'API pour auto-détecter une capture d'écran côté web, donc au mieux : sélecteur Photos pré-trié + instructions claires)

**Son & Haptique** : son personnalisable, retour haptique personnalisé (court/long/double)

**Performance** : mode "prêt", minuterie discrète, historique des tours

**Sécurité & Comptes** : compte admin + mot de passe, réglages verrouillés pour autres utilisateurs, mode démo

**Favoris & Routine** : système de favoris, mode routine (nommer/rechercher/partager)

**Organisation** : catégories d'objets

**Discrétion** : icône d'app personnalisable, fausse fermeture, catégories cachées selon profil

**Aide** : guide des fonctionnalités, moyen de contact

**Compatibilité** : test/adaptation Android

**Divers** : le bouton "Réinitialiser les paramètres" (debug) est encore présent, probablement retiré à terme de la version non admin, mais ne pas supprimer le code, il sera peut-être réintégré, potentiellement sous la forme d'un bouton de rechargement de la page ; `script.js.bak` (ancien monolithe) toujours conservé en backup
