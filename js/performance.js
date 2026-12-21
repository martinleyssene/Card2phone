// ── LANCEMENT ──
// Id de l'objet actuellement chargé dans l'image de performance, images
// préchargées (changement d'objet instantané à l'apparition) et écouteurs
// des déclencheurs à retirer au prochain lancement.
let shownObjectId = null;
let preloadedImages = [];
let triggerCleanups = [];
let seqUses = [];            // par étape de la routine : apparitions dans le cycle en cours
let seqEntryTrigger = [];    // par étape : dernier déclencheur qui l'a fait apparaître
let seqLastTrigger = null;   // dernier déclencheur utilisé, toutes étapes confondues
let revealPending = false;   // vrai pendant qu'on attend la nouvelle image avant de l'afficher
// Page « Prêt » : inclinaison de départ choisie par l'utilisateur ({ g, b }), qui sert de
// « zéro » fixe au parallaxe pour tout le tour. null = pas de page Prêt (ancien
// comportement : le zéro est recalibré à chaque apparition).
let readyPose = null;
let readyListener = null;
let readySamples = [];
// Verrouillage (option) : tant que locked est vrai, aucun déclencheur ne marche. On le
// lève en touchant la zone de déverrouillage choisie (state.settings.unlockZone).
let locked = false;

// Charge un objet dans l'image de performance : image + taille choisie (curseur).
function prepareObject(obj) {
  const img = document.getElementById('object-img');
  const size = document.getElementById('size-slider').value;
  const freshObj = state.objects.find(o => o.id === obj.id);
  const realSize = freshObj?.realSize ?? obj.realSize;
  const baseWidth = realSize ? realSize : 60;
  img.src = obj.src;
  // currentScale : le scale qui correspond à la taille du curseur pour cet objet
  currentScale = (parseInt(size) / 100 * baseWidth * SIZE_CALIBRATION) / 100;
  img.style.transform = `translate(-50%, -50%) scale(${currentScale})`;
  shownObjectId = obj.id;
}

// Objet à faire apparaître pour un déclencheur : celui qui lui est associé,
// sinon l'objet sélectionné.
function objectForTrigger(triggerId) {
  const assigned = triggerId ? state.triggers[triggerId] : null;
  if (assigned !== null && assigned !== undefined) {
    const found = state.objects.find(o => String(o.id) === String(assigned));
    if (found) return found;
  }
  return state.selectedObject;
}

// Routine : liste d'étapes { id, count, triggers }. Chaque étape a son objet, ses
// déclencheurs (plusieurs possibles ; liste vide = tous) et sa répétition. Quand un
// déclencheur est utilisé :
//  1. on garde les étapes qui acceptent ce déclencheur ;
//  2. on prend la PREMIÈRE de ces étapes qui n'a pas fini ses répétitions ;
//  3. si elles ont toutes fini, un nouveau cycle commence (compteurs remis à zéro).
// L'ordre de la liste ne sert donc qu'à départager les étapes qui partagent un
// déclencheur : un déclencheur n'a pas besoin d'attendre son tour.
// Répétitions : count = un nombre (l'objet apparaît ce nombre de fois de suite),
// ou 'trigger' (il réapparaît tant qu'on utilise le même déclencheur, et c'est fini
// dès qu'on en a utilisé un autre entre-temps).
// Renvoie null s'il n'y a pas de routine, false si aucun objet n'est prévu pour ce
// déclencheur (rien n'apparaît).
function nextSequenceObject(triggerId) {
  const steps = (state.sequence || [])
    .map(s => ({
      obj: state.objects.find(o => String(o.id) === String(s.id)),
      count: s.count,
      triggers: Array.isArray(s.triggers) ? s.triggers : []
    }))
    .filter(s => s.obj);
  if (!steps.length) return null;
  const eligible = [];
  steps.forEach((s, i) => {
    if (!s.triggers.length || s.triggers.includes(triggerId)) eligible.push(i);
  });
  if (!eligible.length) return false;
  const finished = i => {
    const uses = seqUses[i] || 0;
    if (uses === 0) return false;
    if (steps[i].count === 'trigger') {
      return seqLastTrigger !== seqEntryTrigger[i] || triggerId !== seqEntryTrigger[i];
    }
    return uses >= steps[i].count;
  };
  let pick = eligible.find(i => !finished(i));
  if (pick === undefined) {
    eligible.forEach(i => { seqUses[i] = 0; });
    pick = eligible[0];
  }
  seqUses[pick] = (seqUses[pick] || 0) + 1;
  seqEntryTrigger[pick] = triggerId;
  seqLastTrigger = triggerId;
  return steps[pick].obj;
}

// Point d'entrée du lancement : passe d'abord par la page « Prêt » si elle est activée
// et utile (capteurs autorisés + parallaxe). skipReady = reprise automatique (au réveil
// du téléphone) : on retourne directement sur le faux fond d'écran.
function launch(skipReady) {
  if (!state.selectedObject) { alert('Sélectionne un objet !'); return; }
  if (skipReady) {
    readyPose = null;
    startPerformance();
    return;
  }
  // Shake ou parallaxe voulus mais capteurs refusés : une page l'explique d'abord
  if (sensorsMissing()) { showSensorPage(); return; }
  afterSensors();
}

function sensorsMissing() {
  return (('shake' in state.triggers) || state.settings.parallax) && !state.sensorPermission;
}

// Étape suivante : page « Prêt » si elle est utile, sinon directement le tour.
function afterSensors() {
  if (state.settings.readyMode && state.sensorPermission && state.settings.parallax) {
    showReadyPage();
    return;
  }
  readyPose = null;
  startPerformance();
}

// ── PAGE « CAPTEURS REFUSÉS » ──
// Le tour continue sans les capteurs ; la page dit simplement ce qui sera désactivé.
function showSensorPage() {
  const page = document.getElementById('sensor-page');
  if (!page) { afterSensors(); return; }
  const txt = document.getElementById('sensor-text');
  if (txt) {
    const lost = [];
    if ('shake' in state.triggers) lost.push("le déclencheur « Shake »");
    if (state.settings.parallax) lost.push('le parallaxe (le mouvement des objets quand tu inclines le téléphone)');
    let t = "L'accès aux capteurs de mouvement n'est pas autorisé. Sans lui : " + lost.join(' et ') + ' ne fonctionnera pas pendant ce tour.';
    if (Object.keys(state.triggers).every(k => k === 'shake')) {
      t += " Comme le shake est ton seul déclencheur, un toucher au centre de l'écran fera apparaître l'objet à la place.";
    }
    txt.textContent = t;
  }
  page.style.display = 'flex';
}

function sensorPageContinue() {
  const page = document.getElementById('sensor-page');
  if (page) page.style.display = 'none';
  afterSensors();
}

function sensorPageRetry() {
  requestSensorPermissions().then(() => {
    if (state.sensorPermission) sensorPageContinue();
  });
}

function sensorPageCancel() {
  const page = document.getElementById('sensor-page');
  if (page) page.style.display = 'none';
}

// ── PAGE « PRÊT » ──
// On tient le téléphone dans la position du tour, puis on touche « Prêt » : cette
// inclinaison devient le zéro du parallaxe, quelle que soit la façon dont l'objet
// apparaît ensuite (coin, shake...).
function showReadyPage() {
  const page = document.getElementById('ready-page');
  if (!page) { readyPose = null; startPerformance(); return; }
  readySamples = [];
  const info = document.getElementById('ready-info');
  if (info) info.textContent = 'Lecture du capteur…';
  if (readyListener) window.removeEventListener('deviceorientation', readyListener);
  readyListener = e => {
    const g = e.gamma || 0;
    const b = e.beta || 0;
    lastGamma = g;
    lastBeta = b;
    readySamples.push({ t: performance.now(), g: g, b: b });
    if (readySamples.length > 120) readySamples.shift();
    if (info) info.textContent = 'Inclinaison : ' + g.toFixed(0) + '° gauche/droite, ' + b.toFixed(0) + '° avant/arrière';
  };
  window.addEventListener('deviceorientation', readyListener);
  const name = document.getElementById('ready-name');
  if (name) {
    const active = (state.routines || []).find(r => r.id === state.activeRoutineId);
    name.textContent = active ? active.name : '';
  }
  page.style.display = 'flex';
}

function closeReadyPage() {
  if (readyListener) window.removeEventListener('deviceorientation', readyListener);
  readyListener = null;
  const page = document.getElementById('ready-page');
  if (page) page.style.display = 'none';
}

function confirmReady() {
  // Moyenne des dernières 0,4 s : insensible à un petit tremblement de la main
  const now = performance.now();
  let use = readySamples.filter(s => now - s.t <= 400);
  if (!use.length) use = readySamples.slice(-1);
  readyPose = use.length
    ? { g: use.reduce((a, s) => a + s.g, 0) / use.length, b: use.reduce((a, s) => a + s.b, 0) / use.length }
    : null; // pas de mesure du capteur : ancien comportement
  closeReadyPage();
  startPerformance();
}

function cancelReady() {
  closeReadyPage();
}

async function startPerformance() {
  if (!state.selectedObject) { alert('Sélectionne un objet !'); return; }

  // Mémorise qu'on est en performance : si le téléphone s'éteint/se
  // recharge, on relance directement sur cette page au réveil.
  try { localStorage.setItem('mp_inPerformance', '1'); } catch(e) {}

  document.getElementById('selection-page').style.display = 'none';
  const perf = document.getElementById('performance-page');
  perf.style.display = 'block';

  // Fond d'écran
  const wpIndex = state.wallpapers.findIndex(w => w !== null);
  if (wpIndex !== -1) {
    document.getElementById('wallpaper').style.backgroundImage = `url(${state.wallpapers[wpIndex]})`;
    // Premier fond non vide = première page de la liste filtrée (celle du swipe)
    state.currentWallpaper = 0;
  }
  applyWallpaperPosition();
  // Sur certains iPhone, env(safe-area-inset-top) n'est pas encore résolu au
  // tout premier rendu : on réapplique une fois de plus après un court délai.
  setTimeout(applyWallpaperPosition, 150);

  // Objet
  const size = document.getElementById('size-slider').value;
  const img = document.getElementById('object-img');
  prepareObject(state.selectedObject);
  img.style.width = '60vmin';
  img.style.maxHeight = 'none';
  img.style.transformOrigin = 'center center';

  // Position initiale centrée
  currentX = window.innerWidth / 2;
  currentY = window.innerHeight / 2;
  dragOffsetX = 0;
  dragOffsetY = 0;
  img.style.left = currentX + 'px';
  img.style.top = currentY + 'px';
  img.style.transform = `translate(-50%, -50%) scale(${currentScale})`;


  // Wake lock
  if (state.settings.wakelock && navigator.wakeLock) {
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch(e) {}
  }

  setupDragAndZoom();
  setupWallpaperSwipe();
  setupThreeFingerSwipe();

  // Les déclencheurs par toucher marchent sans l'autorisation des capteurs :
  // on les installe toujours. Seuls le shake et le parallaxe en ont besoin.
  setupPerformanceTriggers();
  if (state.sensorPermission && state.settings.parallax) setupParallax();
  if (readyPose) { baselineGamma = readyPose.g; baselineBeta = readyPose.b; }

  document.addEventListener('visibilitychange', onVisibilityChange);

  if (DEBUG_MODE) {
    const dbg = document.getElementById('debug-overlay');
    dbg.style.display = 'block';
  }
}

function requestSensorPermissions() {
  const motionPermission = typeof DeviceMotionEvent?.requestPermission === 'function'
    ? DeviceMotionEvent.requestPermission()
    : Promise.resolve('granted');

  const orientationPermission = typeof DeviceOrientationEvent?.requestPermission === 'function'
    ? DeviceOrientationEvent.requestPermission()
    : Promise.resolve('granted');

  return Promise.all([motionPermission, orientationPermission]).then(([motion, orientation]) => {
    if (motion === 'granted' || orientation === 'granted') {
      state.sensorPermission = true;
      saveToStorage();
    }
    syncSensorsToggleUI();
  }).catch(() => {
    // La demande a échoué (souvent parce qu'elle est relancée sans geste
    // utilisateur, ou parce que la permission a été révoquée côté iOS) :
    // sans ce filet, le toggle restait affiché comme actif indéfiniment,
    // même quand les capteurs ne répondaient plus vraiment.
    state.sensorPermission = false;
    saveToStorage();
    syncSensorsToggleUI();
  });
}


// ── AFFICHAGE OBJET ──
// Appelle cb() quand l'image de l'objet est vraiment prête (chargée ET décodée).
// Tant qu'on attend, l'objet reste caché : sinon on voit l'ancienne image, à la taille
// de la nouvelle (une pièce toute petite devient une pièce géante, par exemple).
// maxMs : dernier recours, pour ne jamais rester bloqué sur un objet invisible.
function whenImageReady(img, cb, maxMs) {
  let done = false;
  const fire = () => { if (!done) { done = true; cb(); } };
  const check = () => {
    if (img.complete && img.naturalWidth > 0) {
      if (img.decode) img.decode().then(fire, fire); else fire();
    }
  };
  if (img.complete && img.naturalWidth > 0) {
    check();
  } else {
    img.addEventListener('load', check, { once: true });
    img.addEventListener('error', fire, { once: true });
  }
  setTimeout(fire, maxMs);
}

// Garde les images des objets de la routine déjà décodées en mémoire. Des <img>
// placés dans la page (hors écran) restent en cache bien plus sûrement que de simples
// objets Image() : le changement d'objet devient quasi instantané.
function warmObjectImages() {
  let pool = document.getElementById('preload-pool');
  if (!pool) {
    pool = document.createElement('div');
    pool.id = 'preload-pool';
    pool.style.cssText = 'position:fixed;left:-10000px;top:0;width:60vmin;opacity:0;pointer-events:none;';
    document.body.appendChild(pool);
  }
  pool.innerHTML = '';
  const list = [];
  const add = o => { if (o && !list.includes(o)) list.push(o); };
  (state.sequence || []).forEach(s => add(state.objects.find(o => String(o.id) === String(s.id))));
  Object.keys(state.triggers).forEach(k => add(objectForTrigger(k)));
  add(state.selectedObject);
  list.forEach(o => {
    const im = document.createElement('img');
    im.src = o.src;
    im.style.width = '60vmin';
    pool.appendChild(im);
    if (im.decode) im.decode().catch(() => {});
  });
}

function showObject(triggerId) {
  if (state.objectVisible) return;
  // Chaque déclencheur peut avoir son objet : on ne recharge l'image que si
  // ce n'est pas déjà le bon (ça garde le zoom fait au pincement sinon).
  const seqObj = nextSequenceObject(triggerId);
  if (seqObj === false) return; // aucun objet de la routine pour ce déclencheur
  const obj = seqObj || objectForTrigger(triggerId);
  const switching = !!obj && String(obj.id) !== String(shownObjectId);
  if (switching) prepareObject(obj);
  state.objectVisible = true;
  // Inclinaison de référence, relevée à l'instant du déclencheur. Au shake, la
  // secousse fausse la mesure : on prend celle d'un instant plus tôt.
  const pose = triggerId === 'shake' ? poseBeforeShake() : { g: lastGamma, b: lastBeta };
  // Rien ne bouge (ni parallaxe ni rebond) tant que l'objet n'est pas affiché
  revealPending = true;
  const speed = document.getElementById('speed-slider').value;
  const display = document.getElementById('object-display');
  const reveal = () => {
    if (!revealPending) return; // annulé entre-temps (sortie de la performance)
    revealPending = false;
    if (readyPose) {
      // Position « Prêt » fixe : le zéro ne change pas d'une apparition à l'autre
      baselineGamma = readyPose.g;
      baselineBeta = readyPose.b;
    } else {
      // Calibration : l'inclinaison du téléphone devient le nouveau «centre» du parallaxe
      baselineGamma = pose.g;
      baselineBeta = pose.b;
      parallaxSmooth.x = 0;
      parallaxSmooth.y = 0;
    }
    dragOffsetX = 0;
    dragOffsetY = 0;
    parallaxFilteredTarget.x = window.innerWidth / 2;
    parallaxFilteredTarget.y = window.innerHeight / 2;
    resetBounce();
    display.style.transition = `opacity ${speed}ms ease`;
    display.classList.add('visible');
    if (state.settings.vibration && navigator.vibrate) navigator.vibrate(50);
  };
  // Changement d'objet : on attend que la nouvelle image soit prête avant de
  // l'afficher, sinon on voit un instant l'ancienne le temps que la nouvelle se charge.
  const img = document.getElementById('object-img');
  if (switching) {
    whenImageReady(img, reveal, 3000);
  } else {
    reveal();
  }
}

function hideObject(direction) {
  if (!state.objectVisible) return;
  state.objectVisible = false;
  const img = document.getElementById('object-img');
  const display = document.getElementById('object-display');
  const speed = parseInt(document.getElementById('exit-speed-slider').value);

  let tx = 0, ty = 0;
  const dist = Math.max(window.innerWidth, window.innerHeight);
  // direction peut combiner un axe X et un axe Y (ex: {x:'right', y:'up'})
  // pour que la carte puisse sortir en diagonale, par un coin de l'écran,
  // au lieu d'être forcée à sortir bien alignée sur un seul bord.
  const dx = direction && direction.x;
  const dy = direction && direction.y;

  if (dx === 'right') tx = dist;
  else if (dx === 'left') tx = -dist;
  if (dy === 'down') ty = dist;
  else if (dy === 'up') ty = -dist;

  img.style.transition = `transform ${speed}ms ease-in`;
  img.style.transition = `transform ${speed}ms ease-in`;
  img.style.transform = `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) scale(${currentScale})`;

  const baseScale = currentScale; // garde le scale courant pour la réapparition
  setTimeout(() => {
    display.style.transition = 'none';
    display.style.opacity = '0';
    display.classList.remove('visible');
    img.style.transition = 'none';
    img.style.visibility = 'hidden';
    currentX = window.innerWidth / 2;
    currentY = window.innerHeight / 2;
    dragOffsetX = 0;
    dragOffsetY = 0;
    img.style.left = currentX + 'px';
    img.style.top = currentY + 'px';
    img.style.transform = `translate(-50%, -50%) scale(${baseScale})`;
    // currentScale reste inchangé pour que la prochaine apparition garde la même taille
    setTimeout(() => {
      img.style.visibility = 'visible';
      display.style.opacity = '';
      display.style.transition = '';
    }, 100);
  }, speed);
}

function checkIfOutOfBounds() {
  if (!state.objectVisible) return;
  const img = document.getElementById('object-img');
  const rect = img.getBoundingClientRect();
  const w = window.innerWidth;
  const h = window.innerHeight;
  const visibleX = Math.min(rect.right, w) - Math.max(rect.left, 0);
  const visibleY = Math.min(rect.bottom, h) - Math.max(rect.top, 0);
  // Il faut qu'une part réglable de la carte soit sortie de l'écran (par
  // défaut ~80%, donc ~20% encore visible) pour déclencher la disparition.
  const VISIBLE_RATIO_THRESHOLD = 1 - ((state.settings.exitThreshold ?? 80) / 100);
  const visibleRatioX = rect.width > 0 ? visibleX / rect.width : 0;
  const visibleRatioY = rect.height > 0 ? visibleY / rect.height : 0;
  const outX = visibleRatioX < VISIBLE_RATIO_THRESHOLD;
  const outY = visibleRatioY < VISIBLE_RATIO_THRESHOLD;

  // Si les deux axes sont dépassés en même temps (carte tirée vers un coin),
  // on sort en diagonale plutôt que de forcer un alignement sur un seul bord.
  if (outX || outY) {
    hideObject({
      x: outX ? (currentX > w / 2 ? 'right' : 'left') : null,
      y: outY ? (currentY > h / 2 ? 'down' : 'up') : null
    });
  }
}

// ── DÉCLENCHEURS PERFORMANCE ──
// Plusieurs déclencheurs peuvent être actifs en même temps. Ceux par toucher
// marchent toujours ; seul le shake a besoin de l'autorisation des capteurs.
function setupPerformanceTriggers() {
  // Retire ceux d'un lancement précédent (évite les doublons)
  triggerCleanups.forEach(fn => fn());
  triggerCleanups = [];
  preloadedImages = [];
  // la routine repart de zéro à chaque lancement
  seqUses = [];
  seqEntryTrigger = [];
  seqLastTrigger = null;
  locked = !!state.settings.lockMode;
  // Précharge aussi les objets de la suite (routine)
  (state.sequence || []).forEach(step => {
    const o = state.objects.find(x => String(x.id) === String(step.id));
    if (o) {
      const im = new Image();
      im.src = o.src;
      if (im.decode) im.decode().catch(() => {}); // décodage à l'avance
      preloadedImages.push(im);
    }
  });
  warmObjectImages();

  const active = Object.assign({}, state.triggers);
  // Sécurité : si aucun déclencheur ne peut marcher (ex. seulement le shake sans
  // autorisation), on ajoute le toucher au centre pour ce lancement, afin que
  // l'objet puisse toujours apparaître.
  const usable = Object.keys(active).some(k => k !== 'shake' || state.sensorPermission);
  if (!usable) active['tap-center'] = null;

  Object.keys(active).forEach(key => {
    // Précharge l'objet associé pour que son apparition soit instantanée
    const obj = objectForTrigger(key);
    if (obj) {
      const im = new Image();
      im.src = obj.src;
      if (im.decode) im.decode().catch(() => {}); // décodage à l'avance
      preloadedImages.push(im);
    }

    if (key === 'shake') {
      if (!state.sensorPermission) return;
      window.addEventListener('devicemotion', onShake);
      triggerCleanups.push(() => window.removeEventListener('devicemotion', onShake));
    } else if (key.startsWith('tap-')) {
      const zone = document.getElementById(key);
      if (!zone) return;
      // Verrouillé : ce toucher ne fait jamais apparaître l'objet (il déverrouille
      // seulement, si c'est la bonne zone). Seuls les suivants déclenchent.
      const handler = () => {
        if (locked) { tryUnlock(key); return; }
        showObject(key);
      };
      zone.style.display = 'block';
      zone.addEventListener('pointerdown', handler);
      triggerCleanups.push(() => {
        zone.removeEventListener('pointerdown', handler);
        zone.style.display = '';
      });
    }
  });

  // Verrouillage : la zone de déverrouillage doit répondre même si elle n'est pas un
  // déclencheur du tour. (Si elle en est un, elle a déjà son écouteur ci-dessus.)
  const unlockKey = state.settings.unlockZone || 'tap-tl';
  if (state.settings.lockMode && !(unlockKey in active)) {
    const zone = document.getElementById(unlockKey);
    if (zone) {
      const handler = () => tryUnlock(unlockKey);
      zone.style.display = 'block';
      zone.addEventListener('pointerdown', handler);
      triggerCleanups.push(() => {
        zone.removeEventListener('pointerdown', handler);
        zone.style.display = '';
      });
    }
  }
}

// Déverrouille si on a touché la bonne zone. Ce toucher-là ne déclenche rien.
function tryUnlock(key) {
  if (!locked) return;
  if (key !== (state.settings.unlockZone || 'tap-tl')) return;
  locked = false;
  // Retour discret (si le téléphone sait vibrer : pas le cas des iPhone)
  if (state.settings.vibration && navigator.vibrate) navigator.vibrate(30);
}

function onShake(e) {
  if (locked) return;
  const acc = e.accelerationIncludingGravity;
  if (!acc) return;
  const total = Math.abs(acc.x) + Math.abs(acc.y) + Math.abs(acc.z);
  const now = Date.now();
  if (total > 35 && now - lastShake > 1500) {
    lastShake = now;
    showObject('shake');
  }
}

// ── EXTINCTION ÉCRAN ──
async function onVisibilityChange() {
  if (document.hidden) {
    // Le téléphone s'éteint ou l'app passe en arrière-plan : on NE quitte
    // plus la performance, pour que l'app soit encore sur le faux fond
    // d'écran au réveil du téléphone.
    return;
  }
  // Le système relâche automatiquement le wake lock à l'extinction ; on le
  // redemande au réveil si on est toujours sur la page de performance.
  if (state.settings.wakelock && navigator.wakeLock &&
      document.getElementById('performance-page').style.display === 'block') {
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch(e) {}
  }
}

// ── SORTIE ──
function exitPerformance() {
  try { localStorage.removeItem('mp_inPerformance'); } catch(e) {}
  readyPose = null;
  revealPending = false;
  if (typeof stopParallax === 'function') stopParallax();
  hideObject();
  document.getElementById('performance-page').style.display = 'none';
  document.getElementById('selection-page').style.display = 'flex';
  window.removeEventListener('devicemotion', onShake);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  if (wakeLock) { wakeLock.release(); wakeLock = null; }
  currentScale = 1;
  state.objectVisible = false;
}
