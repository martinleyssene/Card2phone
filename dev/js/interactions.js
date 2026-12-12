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
// Vitesse à laquelle l'objet rattrape sa cible, à 60 images/s (c'était 0.12)
const FOLLOW_BASE = 0.16;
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
const SMALL_REFERENCE_HALF = 100; // demi-taille (px) à partir de laquelle le gain est normal
const MIN_SMALL_GAIN = 0.4;       // gain d'un tout petit objet (0.4 = 2,5x plus lent)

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

// Transforme l'inclinaison lissée en « force » de glissement, avec zone morte.
function marbleDrive(norm) {
  const a = Math.abs(norm);
  if (a <= MARBLE_DEADZONE) return 0;
  return Math.sign(norm) * (a - MARBLE_DEADZONE);
}

function setupParallax() {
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
    if (!state.objectVisible || isDragging) return;

    const { halfW, halfH } = getObjectHalfSize();
    const minX = halfW, maxX = window.innerWidth - halfW;
    const statusH = computeStatusBarHeight();
    const minY = halfH + statusH, maxY = window.innerHeight - halfH;
    // La ZONE de déplacement va d'un bord à l'autre de l'écran, quelle que
    // soit la taille de l'objet (un tilt à fond amène toujours l'objet au
    // bord réel de l'écran).
    const ampX = (maxX - minX) / 2;
    const ampY = (maxY - minY) / 2;

    let targetX, targetY;
    if (isParallaxAllowed() && state.settings.parallax) {
      // Effet « bille » : dragOffsetX/Y est la position de la carte (écart par
      // rapport au centre de l'écran). À chaque image, elle avance selon
      // l'inclinaison actuelle du téléphone, puis les bords de l'écran l'arrêtent.
      // Elle ne revient donc que si le téléphone penche de l'autre côté.
      const gains = parallaxGains(halfW, halfH, ampX, ampY);
      const dt = frames / 60;
      dragOffsetX += marbleDrive(parallaxSmooth.x) * MARBLE_RATE * ampX * gains.x * dt;
      dragOffsetY += marbleDrive(parallaxSmooth.y) * MARBLE_RATE * ampY * gains.y * dt;
      dragOffsetX = Math.min(Math.max(dragOffsetX, minX - window.innerWidth / 2), maxX - window.innerWidth / 2);
      dragOffsetY = Math.min(Math.max(dragOffsetY, minY - window.innerHeight / 2), maxY - window.innerHeight / 2);
      targetX = window.innerWidth / 2 + dragOffsetX;
      targetY = window.innerHeight / 2 + dragOffsetY;
    } else {
      targetX = window.innerWidth / 2 + dragOffsetX;
      targetY = window.innerHeight / 2 + dragOffsetY;
    }
    // Sécurité : jamais en dehors des bords réels de l'objet/écran
    targetX = Math.min(Math.max(targetX, minX), maxX);
    targetY = Math.min(Math.max(targetY, minY), maxY);

    // Second étage de lissage : la cible elle-même tourne en douceur au lieu
    // de changer de direction d'un coup, ce qui arrondit les changements de
    // sens (sans risque de rebond/oscillation, contrairement à un système
    // "ressort" — ici on ne fait qu'enchaîner deux lissages simples).
    const followTarget = 1 - Math.pow(1 - 0.2, frames);
    parallaxFilteredTarget.x += (targetX - parallaxFilteredTarget.x) * followTarget;
    parallaxFilteredTarget.y += (targetY - parallaxFilteredTarget.y) * followTarget;

    // La VITESSE à laquelle l'objet rattrape sa cible (filtrée) dépend
    // UNIQUEMENT de la taille de l'objet (petit = plus lent). L'accélération
    // avec une inclinaison forte est déjà naturelle avec un lerp exponentiel :
    // plus le tilt est fort, plus la cible est loin, donc plus le déplacement
    // par frame est grand, même à facteur constant.
    const REFERENCE_HALF = 100; // ~demi-largeur d'un objet à taille "normale" (100%)
    const sizeFactor = Math.min(1, Math.max(0.4, ((halfW + halfH) / 2) / REFERENCE_HALF));
    const lerp = 1 - Math.pow(1 - FOLLOW_BASE * sizeFactor, frames);

    // On glisse doucement vers la cible filtrée (jamais de téléportation,
    // que ce soit pour le tilt ou pour un retour après un drag hors-cadre)
    currentX += (parallaxFilteredTarget.x - currentX) * lerp;
    currentY += (parallaxFilteredTarget.y - currentY) * lerp;

    const img = document.getElementById('object-img');
    img.style.transition = 'none';
    img.style.left = currentX + 'px';
    img.style.top = currentY + 'px';
    img.style.transform = `translate(-50%, -50%) scale(${currentScale})`;
  }

  window.addEventListener('deviceorientation', e => {
    const gammaRaw = e.gamma || 0;
    const betaRaw = e.beta || 0;
    lastGamma = gammaRaw;
    lastBeta = betaRaw;
    // Temps réel entre deux mesures du capteur, en secondes
    const nowMs = performance.now();
    const gapSec = lastOrientationTime ? (nowMs - lastOrientationTime) / 1000 : 0;
    lastOrientationTime = nowMs;
    const dtSec = gapSec > 0 ? Math.min(Math.max(gapSec, 0.004), 0.1) : 1 / 60;
    // On continue de suivre l'inclinaison même pendant un drag au doigt : au
    // relâchement, la carte repart alors avec la bonne valeur, pas une ancienne.
    if (!state.objectVisible) return;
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
  });

  animFrame = requestAnimationFrame(animate);
}

// ── SWIPE FOND D'ÉCRAN (1 doigt) ──
function setupWallpaperSwipe() {
  const perf = document.getElementById('performance-page');
  let startX = 0, startY = 0, fingers = 0;

  perf.addEventListener('touchstart', e => {
    fingers = e.touches.length;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  perf.addEventListener('touchend', e => {
    if (fingers !== 1 || state.objectVisible) return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
      const wps = state.wallpapers.filter(w => w !== null);
      if (wps.length > 1) {
        state.currentWallpaper = (state.currentWallpaper + (dx < 0 ? 1 : -1) + wps.length) % wps.length;
        document.getElementById('wallpaper').style.backgroundImage = `url(${wps[state.currentWallpaper]})`;
      }
    }
    fingers = 0;
  }, { passive: true });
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
