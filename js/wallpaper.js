// ── FONDS D'ÉCRAN ──
function loadWallpaper(index, input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    state.wallpapers[index - 1] = e.target.result;
    saveToStorage();
    updateWallpaperNames();
  };
  reader.readAsDataURL(file);
}

function updateWallpaperNames() {
  for (let i = 1; i <= 3; i++) {
    const el = document.getElementById(`wp${i}-name`);
    if (el) el.textContent = state.wallpapers[i-1] ? '✓ Défini' : 'Non défini';
  }
}

function populatePhoneSelect() {
  const sel = document.getElementById('phone-model-select');
  if (!sel) return;
  sel.innerHTML = phonePresets.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
  sel.value = state.phoneModel;
}

function onPhoneModelChange() {
  state.phoneModel = document.getElementById('phone-model-select').value;
  saveToStorage();
  applyWallpaperPosition();
}

function onFineTuneChange(val) {
  state.wallpaperFineTune = parseInt(val);
  document.getElementById('finetune-val').textContent = val + 'px';
  saveToStorage();
  applyWallpaperPosition();
}

function detectSafeAreaTop() {
  // Lit la vraie valeur env(safe-area-inset-top) du téléphone (fonctionne sur
  // la plupart des iPhone en PWA installée ; peut renvoyer 0 sur certains
  // Android ou hors PWA, d'où le repli sur un preset).
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;height:0;padding-top:env(safe-area-inset-top, 0px);pointer-events:none;visibility:hidden;';
  document.body.appendChild(probe);
  const val = parseFloat(getComputedStyle(probe).paddingTop) || 0;
  document.body.removeChild(probe);
  return val;
}

function computeStatusBarHeight() {
  const preset = phonePresets.find(p => p.id === state.phoneModel) || phonePresets[0];
  let base;
  if (preset.height === null) {
    const detected = detectSafeAreaTop();
    base = detected > 0 ? detected : 44; // repli si la détection échoue
  } else {
    base = preset.height;
  }
  return Math.max(0, base + (state.wallpaperFineTune || 0));
}

function applyWallpaperPosition() {
  // Le fond d'écran lui-même ne bouge JAMAIS (toujours aligné pile comme la
  // réalité). On pose à la place un bandeau noir en haut, de la hauteur de la
  // vraie barre de statut, pour cacher celle -- fausse -- de la photo.
  const mask = document.getElementById('status-mask');
  const h = computeStatusBarHeight();
  if (mask) mask.style.height = h + 'px';
  updatePhoneDetectInfo();
  const finetuneInfo = document.getElementById('finetune-debug-info');
  if (finetuneInfo) finetuneInfo.textContent = `Bandeau appliqué : ${h.toFixed(0)}px (base + réglage fin)`;
}

// ── ZOOM ET POSITION DU FOND (réglés au pinch zoom) ──
// Par défaut le fond remplit l'écran (cover, collé en haut à gauche). L'utilisateur peut
// l'agrandir/réduire et le déplacer pour le caler sur son vrai écran. Le réglage est
// enregistré en proportions de l'écran (donc valable sur tous les téléphones) et
// appliqué à tous les fonds : s = zoom, x/y = décalage en part de la largeur/hauteur.
state.wallpaperAdjust = state.wallpaperAdjust || { s: 1, x: 0, y: 0 };
const wpNatural = {}; // taille d'origine de chaque fond, pour calculer l'agrandissement

// Affiche le fond src sur le calque el avec le réglage adj (par défaut : celui enregistré)
function layoutWallpaper(el, src, adj) {
  adj = adj || state.wallpaperAdjust;
  el.style.backgroundImage = `url(${src})`;
  el.dataset.wp = src;
  if (adj.s === 1 && adj.x === 0 && adj.y === 0) {
    el.style.backgroundSize = '';
    el.style.backgroundPosition = '';
    el.style.backgroundRepeat = '';
    return;
  }
  const apply = () => {
    const n = wpNatural[src];
    if (!n || el.dataset.wp !== src) return;
    const W = window.innerWidth, H = window.innerHeight;
    const k = Math.max(W / n.w, H / n.h) * adj.s;
    el.style.backgroundSize = `${n.w * k}px ${n.h * k}px`;
    el.style.backgroundPosition = `${adj.x * W}px ${adj.y * H}px`;
    el.style.backgroundRepeat = 'no-repeat';
  };
  if (wpNatural[src]) { apply(); return; }
  const im = new Image();
  im.onload = () => { wpNatural[src] = { w: im.naturalWidth, h: im.naturalHeight }; apply(); };
  im.src = src;
}

let wpAdj = null; // réglage en cours : { s, ox, oy } (décalage en pixels)

function openWallpaperAdjust() {
  const src = state.wallpapers.find(w => w !== null && w !== undefined);
  if (!src) { alert("Choisis d'abord un fond d'écran."); return; }
  const a = state.wallpaperAdjust;
  wpAdj = { s: a.s, ox: a.x * window.innerWidth, oy: a.y * window.innerHeight, src: src };
  document.getElementById('wpadj-mask').style.height = computeStatusBarHeight() + 'px';
  document.getElementById('wallpaper-adjust-page').style.display = 'block';
  wpAdjRender();
}

function wpAdjRender() {
  if (!wpAdj) return;
  layoutWallpaper(document.getElementById('wpadj-bg'), wpAdj.src, {
    s: wpAdj.s, x: wpAdj.ox / window.innerWidth, y: wpAdj.oy / window.innerHeight
  });
}

function wallpaperAdjustValidate() {
  if (wpAdj) {
    state.wallpaperAdjust = { s: wpAdj.s, x: wpAdj.ox / window.innerWidth, y: wpAdj.oy / window.innerHeight };
    saveToStorage();
  }
  wallpaperAdjustCancel();
}

function wallpaperAdjustReset() {
  if (!wpAdj) return;
  wpAdj.s = 1; wpAdj.ox = 0; wpAdj.oy = 0;
  wpAdjRender();
}

function wallpaperAdjustCancel() {
  document.getElementById('wallpaper-adjust-page').style.display = 'none';
  wpAdj = null;
}

// Un doigt : on déplace le fond. Deux doigts : on l'agrandit/réduit autour des doigts.
function setupWallpaperAdjust() {
  const page = document.getElementById('wallpaper-adjust-page');
  if (!page) return;
  let prev = null; // { n, cx, cy, d } du dernier événement
  const read = ts => {
    const n = ts.length;
    if (n === 1) return { n: 1, cx: ts[0].clientX, cy: ts[0].clientY, d: 0 };
    const cx = (ts[0].clientX + ts[1].clientX) / 2, cy = (ts[0].clientY + ts[1].clientY) / 2;
    return { n: 2, cx: cx, cy: cy, d: Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY) };
  };
  page.addEventListener('touchstart', e => {
    prev = e.touches.length ? read(e.touches) : null;
  }, { passive: true });
  page.addEventListener('touchmove', e => {
    if (!wpAdj || !prev || !e.touches.length) return;
    e.preventDefault();
    const cur = read(e.touches);
    if (cur.n !== prev.n) { prev = cur; return; }
    let factor = 1;
    if (cur.n === 2 && prev.d > 0) {
      const ns = Math.min(Math.max(wpAdj.s * cur.d / prev.d, 0.5), 4);
      factor = ns / wpAdj.s;
      wpAdj.s = ns;
    }
    // zoom autour de l'ancien centre des doigts, puis déplacement
    wpAdj.ox = prev.cx - (prev.cx - wpAdj.ox) * factor + (cur.cx - prev.cx);
    wpAdj.oy = prev.cy - (prev.cy - wpAdj.oy) * factor + (cur.cy - prev.cy);
    prev = cur;
    wpAdjRender();
  }, { passive: false });
  page.addEventListener('touchend', e => {
    prev = e.touches.length ? read(e.touches) : null;
  }, { passive: true });
}
setupWallpaperAdjust();

function updatePhoneDetectInfo() {
  // Affiche la valeur réellement détectée (ou l'échec de détection) pour
  // pouvoir diagnostiquer sans avoir besoin du mode ?debug.
  const info = document.getElementById('phone-detect-info');
  if (!info) return;
  if (state.phoneModel !== 'auto') { info.textContent = ''; return; }
  const detected = detectSafeAreaTop();
  info.textContent = detected > 0
    ? `Détection auto : ${detected.toFixed(0)}px`
    : `Détection auto : échec (valeur de secours 44px utilisée). Ne fonctionne que si l'app est ajoutée à l'écran d'accueil et lancée en plein écran depuis là — sinon choisis ton modèle manuellement dans la liste.`;
}
