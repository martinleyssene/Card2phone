// ── DRAG & DROP + PINCH ZOOM ──
function setupDragAndZoom() {
  const img = document.getElementById('object-img');
  let dragging = false;
  let dragStartX, dragStartY, imgStartX, imgStartY;
  let pinchStartDist = 0;
  let pinchStartScale = 1;

  function onDragEnd() {
    dragging = false;
    isDragging = false;
    // On NE recalibre PLUS l'inclinaison neutre ici : le faire rendait le
    // parallaxe incohérent avec l'inclinaison réelle du téléphone si on
    // lâchait la carte alors que le téléphone était penné (le "neutre" ne doit
    // être calibré qu'une seule fois, à l'apparition de l'objet). À la place,
    // on calcule dragOffsetX/Y pour que la cible du parallaxe retombe pile
    // sur la position lâchée, sans toucher à la référence neutre d'origine.
    const { halfW, halfH } = getObjectHalfSize();
    const minX = halfW, maxX = window.innerWidth - halfW;
    const statusH = computeStatusBarHeight();
    const minY = halfH + statusH, maxY = window.innerHeight - halfH;
    const ampX = (maxX - minX) / 2;
    const ampY = (maxY - minY) / 2;
    // Effet « bille » : dragOffsetX/Y EST la position de la carte (écart par
    // rapport au centre de l'écran), donc on y met simplement la position lâchée.
    dragOffsetX = currentX - window.innerWidth / 2;
    dragOffsetY = currentY - window.innerHeight / 2;
    parallaxFilteredTarget.x = currentX;
    parallaxFilteredTarget.y = currentY;
    checkIfOutOfBounds();
  }

  // Touch
  img.addEventListener('touchstart', e => {
    if (e.touches.length === 1) {
      dragging = true;
      isDragging = true;
      dragStartX = e.touches[0].clientX;
      dragStartY = e.touches[0].clientY;
      // On prend la position RÉELLE de l'image au moment du touch (pas currentX/Y qui peut être décalé par le parallaxe)
      const rect = img.getBoundingClientRect();
      imgStartX = rect.left + rect.width / 2;
      imgStartY = rect.top + rect.height / 2;
      currentX = imgStartX;
      currentY = imgStartY;
    } else if (e.touches.length === 2) {
      dragging = false;
      pinchStartDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      pinchStartScale = currentScale;
    }
    e.stopPropagation();
    e.preventDefault();
  }, { passive: false });

  img.addEventListener('touchmove', e => {
    if (e.touches.length === 1 && dragging) {
      currentX = imgStartX + (e.touches[0].clientX - dragStartX);
      currentY = imgStartY + (e.touches[0].clientY - dragStartY);
      applyTransform();
    } else if (e.touches.length === 2 && !state.settings.zoomLock) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      // Le scale minimum est 0.1 (10% de la taille de base), maximum 4x la taille de base
      currentScale = Math.min(Math.max(pinchStartScale * (dist / pinchStartDist), 0.1), pinchStartScale * 4);
      applyTransform();
    }
    e.stopPropagation();
  }, { passive: true });

  img.addEventListener('touchend', () => {
    onDragEnd();
  });

  // Mouse (pour test PC)
  img.addEventListener('mousedown', e => {
    dragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    imgStartX = currentX;
    imgStartY = currentY;
    e.preventDefault();
    e.stopPropagation();
  });

  document.addEventListener('mousemove', e => {
    if (!dragging) return;
    currentX = imgStartX + (e.clientX - dragStartX);
    currentY = imgStartY + (e.clientY - dragStartY);
    applyTransform();
  });

  document.addEventListener('mouseup', () => {
    onDragEnd();
  });
}

function applyTransform() {
  const img = document.getElementById('object-img');
  img.style.transition = 'none';
  img.style.left = currentX + 'px';
  img.style.top = currentY + 'px';
  img.style.transform = `translate(-50%, -50%) scale(${currentScale})`;
}

// ── PARALLAXE ──
function getObjectHalfSize() {
  // Utilise getBoundingClientRect qui tient compte du transform CSS
  const img = document.getElementById('object-img');
  const rect = img.getBoundingClientRect();
  return { halfW: rect.width / 2, halfH: rect.height / 2 };
}

function isParallaxAllowed() {
  const { halfW, halfH } = getObjectHalfSize();
  return halfW < window.innerWidth / 2 && halfH < window.innerHeight / 2;
}

// ── RÉGLAGES DE FLUIDITÉ DU PARALLAXE (à ajuster ici) ──
// Lissage du capteur : plus le téléphone bouge vite, moins on lisse (réactif) ;
// quand il est presque immobile, on lisse beaucoup (anti-tremblement de la main).
const SMOOTH_MIN_CUTOFF = 1.0; // lissage au repos (plus petit = plus doux, mais plus de retard)
const SMOOTH_SPEED_GAIN = 2.5; // plus grand = devient réactif plus vite dès que ça bouge
// Vitesse (px/s) à laquelle la carte rattrape sa position cible quand elles
// sont éloignées (après un lâcher hors écran, un zoom...). Vitesse CONSTANTE :
// l'ancien lissage exponentiel ralentissait la carte à l'approche du bord.
const CATCHUP_SPEED = 1200;
// Un gros objet a peu de place pour bouger : même penché, il parcourt peu de
// pixels, d'où l'impression de lenteur. On amplifie donc son mouvement pour
// qu'il aille aussi vite qu'un objet de taille moyenne (il atteint juste le bord
// avec moins d'inclinaison).
const AMP_REFERENCE = 120; // demi-course (px) d'un objet « moyen »
const MAX_AMP_BOOST = 3;   // amplification maximale

function parallaxBoost(amp) {
  return Math.min(MAX_AMP_BOOST, Math.max(1, AMP_REFERENCE / Math.max(amp, 1)));
}

// ── VITESSE SELON LA TAILLE DE L'OBJET ──
// Un petit objet (ou un objet dézoomé) a tout l'écran pour bouger : à
// inclinaison égale il parcourt donc beaucoup plus de pixels qu'un gros et
// paraît bien trop rapide. On réduit donc son « gain » : à inclinaison égale,
// il glisse moins vite (et peut toujours atteindre les bords).
const SMALL_REFERENCE_HALF = 90;  // demi-taille (px) à partir de laquelle le gain est normal
const MIN_SMALL_GAIN = 0.5;       // gain d'un tout petit objet (0.5 = 2x plus lent)

function parallaxGains(halfW, halfH, ampX, ampY) {
  const avgHalf = (halfW + halfH) / 2;
  const small = Math.min(1, Math.max(MIN_SMALL_GAIN, avgHalf / SMALL_REFERENCE_HALF));
  return { x: small * parallaxBoost(ampX), y: small * parallaxBoost(ampY) };
}

// ── EFFET « BILLE » ──
// La carte se comporte comme une bille posée sur le téléphone : tant que le
// téléphone reste penché d'un côté (par rapport à sa position au moment où la
// carte est apparue), elle continue de glisser vers ce côté, puis reste collée
// au bord. Elle ne repart dans l'autre sens que si le téléphone est penché de
// l'autre côté. Plus l'inclinaison est forte, plus elle glisse vite.
const MARBLE_RATE = 2.0;      // vitesse de glissement (plus grand = plus rapide)
const MARBLE_DEADZONE = 0.12; // petite inclinaison (~1,5°) ignorée : évite que la carte dérive toute seule
const MARBLE_MAX_NORM = 2;    // inclinaison maximale prise en compte (2 = ~28°)
// Inertie : la carte a sa propre vitesse, qui ne s'arrête pas net quand tu
// remets le téléphone à plat : elle garde son élan et ralentit progressivement.
const MARBLE_ACCEL_TIME = 0.08; // s : temps pour atteindre la vitesse demandée (petit = plus réactif)
const MARBLE_COAST_TIME = 0.45; // s : élan quand tu redresses (grand = glisse plus longtemps avant de s'arrêter)
const MARBLE_BRAKE_TIME = 0.2;  // s : freinage quand tu penches dans l'autre sens (grand = plus lent à repartir)

// Transforme l'inclinaison lissée en « force » de glissement, avec zone morte.
function marbleDrive(norm) {
  const a = Math.abs(norm);
  if (a <= MARBLE_DEADZONE) return 0;
  return Math.sign(norm) * (a - MARBLE_DEADZONE);
}

// ── REBOND ──
// Quand la carte arrive sur un bord, elle rebondit vers l'intérieur de l'écran :
// fort si elle arrivait vite, quasi nul si elle arrivait doucement.
const BOUNCE_MIN_SPEED = 60;    // px/s : en dessous, aucun rebond
const BOUNCE_FULL_SPEED = 500;  // px/s : vitesse d'arrivée qui donne le rebond maximal
const BOUNCE_MAX_PX = 45;       // hauteur du plus fort rebond (en px)
const BOUNCE_GRAVITY = 1600;    // plus grand = rebond plus sec et plus court
const BOUNCE_REBOUND = 0.55;    // part de la vitesse gardée à chaque rebond suivant (plus petit = s'arrête plus vite)
const BOUNCE_STOP_SPEED = 45;   // px/s : en dessous, le rebond s'arrête

// État de chaque axe : vel = vitesse de la carte elle-même (px/s), puis pour le
// rebond : b = écart vers l'intérieur (px), v = vitesse de ce petit saut,
// dir = sens de l'intérieur (+1 = vers la droite/le bas).
const parallaxBounce = {
  x: { vel: 0, b: 0, v: 0, dir: 1 },
  y: { vel: 0, b: 0, v: 0, dir: 1 }
};

function resetBounce() {
  parallaxBounce.x.vel = 0; parallaxBounce.x.b = 0; parallaxBounce.x.v = 0;
  parallaxBounce.y.vel = 0; parallaxBounce.y.b = 0; parallaxBounce.y.v = 0;
}

// Fait avancer la carte d'une image sur un axe, détecte le choc contre le bord
// et met à jour le rebond. offset = position (écart au centre de l'écran),
// renvoie la nouvelle position, toujours comprise entre minOff et maxOff.
function marbleStep(axis, offset, norm, amp, gain, minOff, maxOff, dt) {
  const bn = parallaxBounce[axis];
  // Vitesse voulue par l'inclinaison actuelle (px/s, signée)
  const wanted = marbleDrive(norm) * MARBLE_RATE * amp * gain;
  // La carte a sa propre vitesse (bn.vel), qui rejoint la vitesse voulue avec
  // de l'inertie : rapidement quand on pousse plus fort, lentement quand on
  // relâche (elle garde son élan), moyennement quand on penche à l'envers.
  let tau;
  if (wanted * bn.vel < 0) tau = MARBLE_BRAKE_TIME;
  else if (Math.abs(wanted) >= Math.abs(bn.vel)) tau = MARBLE_ACCEL_TIME;
  else tau = MARBLE_COAST_TIME;
  bn.vel += (wanted - bn.vel) * (1 - Math.exp(-dt / tau));
  if (wanted === 0 && Math.abs(bn.vel) < 2) bn.vel = 0; // arrêt final propre
  const vel = bn.vel;
  let next = offset + vel * dt;

  // Choc : la carte atteint un bord alors qu'elle n'y était pas encore
  // (une carte déjà collée au bord ne rebondit pas en boucle).
  let away = 0;
  if (vel > 0 && offset < maxOff - 0.5 && next >= maxOff) away = -1;
  else if (vel < 0 && offset > minOff + 0.5 && next <= minOff) away = 1;
  if (away !== 0) {
    const ratio = Math.min(1, Math.max(0, (Math.abs(vel) - BOUNCE_MIN_SPEED) / (BOUNCE_FULL_SPEED - BOUNCE_MIN_SPEED)));
    const h = BOUNCE_MAX_PX * Math.pow(ratio, 1.5);
    if (h > 0.5) {
      bn.b = 0;
      bn.v = Math.sqrt(2 * BOUNCE_GRAVITY * h);
      bn.dir = away;
    }
  }
  next = Math.min(Math.max(next, minOff), maxOff);
  // Arrêtée par le bord : la carte perd sa vitesse vers ce bord
  if ((next >= maxOff && bn.vel > 0) || (next <= minOff && bn.vel < 0)) bn.vel = 0;

  // Le petit saut vers l'intérieur : la gravité le ramène vers le bord, et à
  // chaque retour il repart plus petit, jusqu'à s'arrêter.
  if (bn.v !== 0 || bn.b > 0) {
    bn.v -= BOUNCE_GRAVITY * dt;
    bn.b += bn.v * dt;
    if (bn.b <= 0) {
      bn.b = 0;
      bn.v = -bn.v * BOUNCE_REBOUND;
      if (bn.v < BOUNCE_STOP_SPEED) bn.v = 0;
    }
  }
  return next;
}

// Historique des dernières mesures d'inclinaison (~1,5 s). Au shake, l'inclinaison
// « à l'instant du déclencheur » est faussée par la secousse elle-même : on prend
// celle d'un instant plus tôt, quand le téléphone était encore stable.
const tiltHistory = [];
function poseBeforeShake() {
  const cutoff = performance.now() - 350;
  for (let i = tiltHistory.length - 1; i >= 0; i--) {
    if (tiltHistory[i].t <= cutoff) return { g: tiltHistory[i].g, b: tiltHistory[i].b };
  }
  return { g: lastGamma, b: lastBeta };
}

// Arrête la boucle du parallaxe et son écoute du capteur. Sans ça, chaque lancement
// en ajoutait une de plus (qui tournaient toutes en même temps sur la même carte :
// vitesse et rebonds multipliés).
let parallaxCleanup = null;
function stopParallax() {
  if (parallaxCleanup) { parallaxCleanup(); parallaxCleanup = null; }
}

function setupParallax() {
  stopParallax();
  let animFrame = null;
  let lastFrameTime = 0;
  let lastOrientationTime = 0;
  const rawPrev = { x: 0, y: 0 };
  const rawSpeed = { x: 0, y: 0 };
  const MAX_TILT_X = 14; // degrés d'inclinaison gauche-droite (depuis ta position de départ) pour atteindre le bord
  const MAX_TILT_Y = 11; // degrés d'inclinaison avant-arrière (depuis ta position de départ) pour atteindre le bord

  function animate() {
    animFrame = requestAnimationFrame(animate);
    // Temps écoulé depuis la dernière image, en « images à 60/s » (1 = 16,7 ms).
    // Sert à garder la même vitesse même si l'iPhone passe à 30 images/s
    // (mode économie d'énergie, par exemple).
    const nowT = performance.now();
    const frames = lastFrameTime ? Math.min((nowT - lastFrameTime) / 16.667, 3) : 1;
    lastFrameTime = nowT;
    // Rien ne bouge tant que l'objet est caché, qu'on le tient au doigt, ou qu'on
    // attend que sa nouvelle image soit prête (revealPending)
    if (!state.objectVisible || isDragging || revealPending) { resetBounce(); return; }

    const { halfW, halfH } = getObjectHalfSize();
    const statusH = computeStatusBarHeight();
    // Bornes de déplacement du CENTRE de l'objet. Objet plus petit que l'écran :
    // de bord à bord. Objet plus grand que l'écran sur un axe, les bornes s'inversent
    // (min > max) : on les remet dans l'ordre, et l'objet glisse alors entre « son bord
    // gauche touche le bord de l'écran » et « son bord droit touche l'autre bord »,
    // donc sans jamais laisser de vide. (Avant, ces bornes inversées collaient les
    // grands objets au bord gauche, bloqués jusqu'au dézoom.)
    const edgeX1 = halfW, edgeX2 = window.innerWidth - halfW;
    const edgeY1 = halfH + statusH, edgeY2 = window.innerHeight - halfH;
    const minX = Math.min(edgeX1, edgeX2), maxX = Math.max(edgeX1, edgeX2);
    const minY = Math.min(edgeY1, edgeY2), maxY = Math.max(edgeY1, edgeY2);
    // La ZONE de déplacement va d'un bord à l'autre de l'écran, quelle que
    // soit la taille de l'objet (un tilt à fond amène toujours l'objet au
    // bord réel de l'écran).
    const ampX = (maxX - minX) / 2;
    const ampY = (maxY - minY) / 2;

    let targetX, targetY;
    if (state.settings.parallax) {
      // Effet « bille » : dragOffsetX/Y est la position de la carte (écart par
      // rapport au centre de l'écran). À chaque image, elle avance selon
      // l'inclinaison actuelle du téléphone, puis les bords de l'écran l'arrêtent.
      // Elle ne revient donc que si le téléphone penche de l'autre côté.
      const gains = parallaxGains(halfW, halfH, ampX, ampY);
      const dt = frames / 60;
      dragOffsetX = marbleStep('x', dragOffsetX, parallaxSmooth.x, ampX, gains.x,
        minX - window.innerWidth / 2, maxX - window.innerWidth / 2, dt);
      dragOffsetY = marbleStep('y', dragOffsetY, parallaxSmooth.y, ampY, gains.y,
        minY - window.innerHeight / 2, maxY - window.innerHeight / 2, dt);
      // Le rebond s'ajoute à la position, vers l'intérieur de l'écran
      targetX = window.innerWidth / 2 + dragOffsetX + parallaxBounce.x.dir * parallaxBounce.x.b;
      targetY = window.innerHeight / 2 + dragOffsetY + parallaxBounce.y.dir * parallaxBounce.y.b;
    } else {
      targetX = window.innerWidth / 2 + dragOffsetX;
      targetY = window.innerHeight / 2 + dragOffsetY;
    }
    // Sécurité : jamais en dehors des bornes ci-dessus (bornes toujours dans l'ordre)
    targetX = Math.min(Math.max(targetX, minX), maxX);
    targetY = Math.min(Math.max(targetY, minY), maxY);

    // La carte suit directement sa position cible : en effet « bille », cette
    // position est déjà fluide (elle vient d'une inclinaison lissée), et tout
    // lissage supplémentaire ralentissait la carte à l'approche du bord.
    // Seul cas de rattrapage : si la cible est loin (après un lâcher hors
    // écran, un zoom...), la carte la rejoint à vitesse constante, sans jamais
    // se téléporter.
    const maxStep = CATCHUP_SPEED * (frames / 60);
    currentX += Math.min(Math.max(targetX - currentX, -maxStep), maxStep);
    currentY += Math.min(Math.max(targetY - currentY, -maxStep), maxStep);

    const img = document.getElementById('object-img');
    img.style.transition = 'none';
    img.style.left = currentX + 'px';
    img.style.top = currentY + 'px';
    img.style.transform = `translate(-50%, -50%) scale(${currentScale})`;
  }

  const onOrientation = e => {
    const gammaRaw = e.gamma || 0;
    const betaRaw = e.beta || 0;
    lastGamma = gammaRaw;
    lastBeta = betaRaw;
    const tNow = performance.now();
    tiltHistory.push({ t: tNow, g: gammaRaw, b: betaRaw });
    while (tiltHistory.length && tNow - tiltHistory[0].t > 1500) tiltHistory.shift();
    // Temps réel entre deux mesures du capteur, en secondes
    const nowMs = performance.now();
    const gapSec = lastOrientationTime ? (nowMs - lastOrientationTime) / 1000 : 0;
    lastOrientationTime = nowMs;
    const dtSec = gapSec > 0 ? Math.min(Math.max(gapSec, 0.004), 0.1) : 1 / 60;
    // On continue de suivre l'inclinaison même pendant un drag au doigt : au
    // relâchement, la carte repart alors avec la bonne valeur, pas une ancienne.
    // Avec une position « Prêt » fixe, on suit l'inclinaison même objet caché : la
    // carte repart alors tout de suite avec la bonne valeur à l'apparition.
    if (!state.objectVisible && !readyPose) return;
    // Inclinaison par rapport à la position de départ, plafonnée pour qu'un
    // grand geste ne rende pas la carte trop rapide.
    const normX = Math.min(Math.max((gammaRaw - baselineGamma) / MAX_TILT_X, -MARBLE_MAX_NORM), MARBLE_MAX_NORM);
    const normY = Math.min(Math.max((betaRaw - baselineBeta) / MAX_TILT_Y, -MARBLE_MAX_NORM), MARBLE_MAX_NORM);
    // Lissage adaptatif : la part de lissage dépend de la vitesse du geste.
    // (Ce n'est PAS l'ancien multiplicateur d'intensité de l'inclinaison : ici
    // on ne ralentit jamais l'objet, on réduit seulement le retard quand ça bouge.)
    const alphaFor = (axis, norm) => {
      const speed = gapSec > 0.1 ? 0 : Math.abs(norm - rawPrev[axis]) / dtSec;
      rawPrev[axis] = norm;
      rawSpeed[axis] += (speed - rawSpeed[axis]) * 0.3;
      const cutoff = SMOOTH_MIN_CUTOFF + SMOOTH_SPEED_GAIN * rawSpeed[axis];
      const tau = 1 / (2 * Math.PI * cutoff);
      return dtSec / (dtSec + tau);
    };
    parallaxSmooth.x += (normX - parallaxSmooth.x) * alphaFor('x', normX);
    parallaxSmooth.y += (normY - parallaxSmooth.y) * alphaFor('y', normY);

    if (DEBUG_MODE) {
      const { halfW, halfH } = getObjectHalfSize();
      const minX = halfW, maxX = window.innerWidth - halfW;
      const minY = halfH, maxY = window.innerHeight - halfH;
      const dbg = document.getElementById('debug-overlay');
      if (dbg) dbg.textContent =
        `gamma: ${gammaRaw.toFixed(1)}  beta: ${betaRaw.toFixed(1)}\n` +
        `normX: ${normX.toFixed(2)}  normY: ${normY.toFixed(2)}\n` +
        `smoothNormX: ${parallaxSmooth.x.toFixed(2)}  smoothNormY: ${parallaxSmooth.y.toFixed(2)}\n` +
        `halfW: ${halfW.toFixed(0)}  halfH: ${halfH.toFixed(0)}\n` +
        `screen: ${window.innerWidth}x${window.innerHeight}\n` +
        `minX-maxX: ${minX.toFixed(0)}-${maxX.toFixed(0)}\n` +
        `minY-maxY: ${minY.toFixed(0)}-${maxY.toFixed(0)}\n` +
        `currentX: ${currentX.toFixed(0)}  currentY: ${currentY.toFixed(0)}\n` +
        `dragOffsetX: ${dragOffsetX.toFixed(0)}  dragOffsetY: ${dragOffsetY.toFixed(0)}\n` +
        `parallaxAllowed: ${isParallaxAllowed()}  toggle: ${state.settings.parallax}`;
    }
  };
  window.addEventListener('deviceorientation', onOrientation);

  animFrame = requestAnimationFrame(animate);
  parallaxCleanup = () => {
    cancelAnimationFrame(animFrame);
    window.removeEventListener('deviceorientation', onOrientation);
  };
}

// ── SWIPE FOND D'ÉCRAN (1 doigt) ──
// Changement de page « façon iOS » : le fond suit le doigt, la page voisine arrive
// juste à côté, puis le mouvement se termine tout seul en décélérant (ou revient en
// arrière si le geste était trop court). Deux calques : #wallpaper (page affichée) et
// #wallpaper-next (page voisine, cachée en dehors d'un glissement).
let wallpaperSwipeReady = false;
let wallpaperImages = []; // fonds préchargés et décodés : pas de blanc pendant le glissement

function setupWallpaperSwipe() {
  const perf = document.getElementById('performance-page');
  const curEl = document.getElementById('wallpaper');
  const nextEl = document.getElementById('wallpaper-next');
  if (!perf || !curEl || !nextEl) return;
  // Préchargement refait à chaque lancement (les fonds ont pu changer)
  wallpaperImages = state.wallpapers.filter(w => w !== null).map(src => {
    const im = new Image();
    im.src = src;
    if (im.decode) im.decode().catch(() => {});
    return im;
  });
  // Les écouteurs ne sont ajoutés qu'une fois (sinon chaque lancement en ajouterait
  // d'autres et un seul glissement changerait plusieurs fois de page)
  if (wallpaperSwipeReady) return;
  wallpaperSwipeReady = true;

  const SNAP_MS = 260;
  // Largeur max (px) du fondu entre les deux pages. Deux captures d'écran voisines n'ont
  // pas exactement le même dégradé de fond : collées bord à bord, elles montraient une
  // ligne nette à la jonction. On les fait donc se chevaucher et se fondre l'une dans
  // l'autre. Calculé sur la largeur de l'écran, donc valable pour tous les téléphones.
  const FEATHER_MAX_PX = 120;
  const FEATHER_MAX_RATIO = 0.3;
  const COMMIT_RATIO = 0.25;   // part de la largeur à dépasser pour changer de page
  const COMMIT_SPEED = 0.5;    // px/ms : un geste rapide change de page même s'il est court
  const wallpapers = () => state.wallpapers.filter(w => w !== null);
  let tracking = false, horizontal = false, animating = false;
  let startX = 0, startY = 0, startT = 0, dx = 0, dir = 0, curIndex = 0;

  function showNeighbour(d) {
    const wps = wallpapers();
    dir = d;
    const idx = (curIndex + dir + wps.length) % wps.length;
    nextEl.style.backgroundImage = `url(${wps[idx]})`;
    nextEl.style.display = 'block';
  }

  // Place les deux pages pour un décalage x de la page affichée. La page voisine
  // déborde de f px sur l'autre et son bord devient transparent sur ces f px (masque) :
  // c'est ce fondu qui efface la ligne de jonction. f vaut 0 au début et à la fin du
  // glissement (pas de bande parasite), et est maximal au milieu.
  function place(x) {
    const w = window.innerWidth;
    const p = Math.min(1, Math.abs(x) / w);
    const f = Math.min(FEATHER_MAX_PX, w * FEATHER_MAX_RATIO) * Math.sin(Math.PI * p);
    curEl.style.transform = `translate3d(${x}px,0,0)`;
    nextEl.style.transform = `translate3d(${x + (dir > 0 ? w - f : -(w - f))}px,0,0)`;
    const mask = `linear-gradient(${dir > 0 ? 'to right' : 'to left'}, transparent 0, #000 ${f}px)`;
    nextEl.style.webkitMaskImage = mask;
    nextEl.style.maskImage = mask;
  }

  // Fin du geste : on anime nous-mêmes le mouvement (image par image) pour que le
  // fondu suive, en décélérant vers la fin. commit = on change de page, sinon retour.
  function settle(commit) {
    tracking = false;
    if (!horizontal || dir === 0) { horizontal = false; return; }
    animating = true;
    const w = window.innerWidth;
    const from = dx;
    const to = commit ? -dir * w : 0;
    const t0 = performance.now();
    const step = now => {
      const t = Math.min(1, (now - t0) / SNAP_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      place(from + (to - from) * eased);
      if (t < 1) { requestAnimationFrame(step); return; }
      // La page voisine devient la page affichée : même image au même endroit,
      // donc aucun à-coup quand on remet les calques à zéro.
      if (commit) {
        const wps = wallpapers();
        curIndex = (curIndex + dir + wps.length) % wps.length;
        state.currentWallpaper = curIndex;
        curEl.style.backgroundImage = nextEl.style.backgroundImage;
      }
      curEl.style.transform = '';
      nextEl.style.transform = '';
      nextEl.style.webkitMaskImage = '';
      nextEl.style.maskImage = '';
      nextEl.style.display = 'none';
      horizontal = false;
      dir = 0;
      animating = false;
    };
    requestAnimationFrame(step);
  }

  perf.addEventListener('touchstart', e => {
    const wps = wallpapers();
    if (animating || e.touches.length !== 1 || state.objectVisible || wps.length < 2) {
      tracking = false;
      return;
    }
    tracking = true;
    horizontal = false;
    dir = 0;
    dx = 0;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    startT = Date.now();
    curIndex = ((state.currentWallpaper % wps.length) + wps.length) % wps.length;
  }, { passive: true });

  perf.addEventListener('touchmove', e => {
    if (!tracking) return;
    // Un 2e doigt, ou un objet qui apparaît en cours de route : on annule en douceur
    if (e.touches.length !== 1 || state.objectVisible) { settle(false); return; }
    const x = e.touches[0].clientX - startX;
    const y = e.touches[0].clientY - startY;
    if (!horizontal) {
      if (Math.abs(x) < 8 && Math.abs(y) < 8) return;
      if (Math.abs(y) > Math.abs(x)) { tracking = false; return; } // geste plutôt vertical
      horizontal = true;
      dir = 0;
    }
    // Le sens peut changer en cours de glissement : on change alors de page voisine
    const d = x < 0 ? 1 : -1;
    if (d !== dir) showNeighbour(d);
    dx = x;
    place(dx);
  }, { passive: true });

  const onEnd = () => {
    if (!tracking || !horizontal) { tracking = false; return; }
    const dt = Math.max(1, Date.now() - startT);
    const speed = Math.abs(dx) / dt;
    const commit = Math.abs(dx) > window.innerWidth * COMMIT_RATIO ||
                   (speed > COMMIT_SPEED && Math.abs(dx) > 30);
    settle(commit);
  };
  perf.addEventListener('touchend', onEnd, { passive: true });
  perf.addEventListener('touchcancel', () => settle(false), { passive: true });
}

// ── SWIPE 3 DOIGTS VERS LE BAS ──
function setupThreeFingerSwipe() {
  const perf = document.getElementById('performance-page');
  let startY = 0, fingers = 0;

  perf.addEventListener('touchstart', e => {
    fingers = e.touches.length;
    if (fingers === 3) startY = e.touches[0].clientY;
  }, { passive: true });

  perf.addEventListener('touchend', e => {
    if (fingers === 3) {
      const dy = e.changedTouches[0].clientY - startY;
      if (dy > 80) exitPerformance();
    }
    fingers = 0;
  }, { passive: true });
}
