// ── ROUTINES ──
// Une routine = un « tour enregistré » : une copie des réglages (objet,
// déclencheurs, suite d'objets, taille, vitesses, options) qu'on nomme et
// qu'on recharge en un tap. Elle retient les objets par leur identifiant, sans
// recopier les images (ça saturerait vite le stockage du téléphone).
// Elle peut aussi contenir une « suite d'objets » : à chaque apparition, c'est
// l'objet suivant de la liste qui apparaît, dans l'ordre.

state.sequence = [];          // ids des objets de la suite (vide = pas de suite)
state.routines = [];          // [{ id, name, config }]
state.activeRoutineId = null; // dernière routine chargée ou enregistrée

const TOGGLE_KEYS = ['parallax', 'vibration', 'sound', 'wakelock', 'repeat', 'zoomLock'];
const SMALL_BTN_STYLE = 'background:#222;color:#fff;border:none;padding:6px 10px;border-radius:8px;font-size:13px';

// ── STOCKAGE ──
function saveRoutines() {
  try {
    localStorage.setItem('mp_routines', JSON.stringify(state.routines));
    localStorage.setItem('mp_active_routine', state.activeRoutineId || '');
  } catch (e) {}
}

function saveSequence() {
  try { localStorage.setItem('mp_sequence', JSON.stringify(state.sequence)); } catch (e) {}
}

function loadRoutines() {
  try {
    const r = JSON.parse(localStorage.getItem('mp_routines') || '[]');
    if (Array.isArray(r)) state.routines = r.filter(x => x && typeof x.name === 'string' && x.config);
    const s = JSON.parse(localStorage.getItem('mp_sequence') || '[]');
    if (Array.isArray(s)) state.sequence = s.map(String);
    state.activeRoutineId = localStorage.getItem('mp_active_routine') || null;
  } catch (e) {}
}

// ── SYNCHRO DE L'INTERFACE ──
// Remet les interrupteurs d'accord avec state.settings (au chargement de la
// page, et après le chargement d'une routine).
function syncSettingsToggles() {
  TOGGLE_KEYS.forEach(key => {
    const el = document.getElementById('toggle-' + key);
    if (el) el.classList.toggle('on', !!state.settings[key]);
  });
}

function setSlider(sliderId, labelId, value, suffix) {
  const slider = document.getElementById(sliderId);
  const label = document.getElementById(labelId);
  if (!slider || value === undefined || value === null) return;
  slider.value = value;
  if (label) label.textContent = value + suffix;
}

// ── CONFIGURATION ──
// Copie des réglages actuels (ce qui est enregistré dans une routine)
function currentConfig() {
  return {
    triggers: JSON.parse(JSON.stringify(state.triggers)),
    sequence: state.sequence.slice(),
    selectedObject: state.selectedObject ? String(state.selectedObject.id) : null,
    size: document.getElementById('size-slider').value,
    speed: document.getElementById('speed-slider').value,
    exitSpeed: document.getElementById('exit-speed-slider').value,
    settings: JSON.parse(JSON.stringify(state.settings))
  };
}

// Applique une configuration enregistrée
function applyConfig(cfg) {
  if (cfg.triggers && typeof cfg.triggers === 'object' && Object.keys(cfg.triggers).length) {
    state.triggers = JSON.parse(JSON.stringify(cfg.triggers));
  }
  state.sequence = (cfg.sequence || []).map(String)
    .filter(id => state.objects.some(o => String(o.id) === id));
  if (cfg.settings) state.settings = { ...state.settings, ...cfg.settings };
  setSlider('size-slider', 'size-val', cfg.size, '%');
  setSlider('speed-slider', 'speed-val', cfg.speed, 'ms');
  setSlider('exit-speed-slider', 'exit-speed-val', cfg.exitSpeed, 'ms');
  setSlider('exit-threshold-slider', 'exit-threshold-val', state.settings.exitThreshold, '%');
  syncSettingsToggles();
  setupTriggerButtons();
  renderSequenceEditor();
  const found = cfg.selectedObject
    ? state.objects.find(o => String(o.id) === String(cfg.selectedObject))
    : null;
  if (found) selectObject(found); else renderObjects();
  saveToStorage();
  saveSequence();
}

// ── ROUTINES : ACTIONS ──
function saveRoutine() {
  const active = state.routines.find(r => r.id === state.activeRoutineId);
  const name = (prompt('Nom de la routine :', active ? active.name : '') || '').trim().slice(0, 40);
  if (!name) return;
  const existing = state.routines.find(r => r.name.toLowerCase() === name.toLowerCase());
  if (existing && !confirm('Remplacer la routine « ' + existing.name + ' » par les réglages actuels ?')) return;
  const config = currentConfig();
  if (existing) {
    existing.name = name;
    existing.config = config;
    state.activeRoutineId = existing.id;
  } else {
    const r = { id: 'r' + Date.now(), name: name, config: config };
    state.routines.push(r);
    state.activeRoutineId = r.id;
  }
  saveRoutines();
  renderRoutines();
}

function loadRoutine(id) {
  const r = state.routines.find(x => x.id === id);
  if (!r) return;
  applyConfig(r.config);
  state.activeRoutineId = id;
  saveRoutines();
  renderRoutines();
}

function deleteRoutine(id) {
  const r = state.routines.find(x => x.id === id);
  if (!r || !confirm('Supprimer la routine « ' + r.name + ' » ?')) return;
  state.routines = state.routines.filter(x => x.id !== id);
  if (state.activeRoutineId === id) state.activeRoutineId = null;
  saveRoutines();
  renderRoutines();
}

function makeButton(text, onclick) {
  const b = document.createElement('button');
  b.textContent = text;
  b.style.cssText = SMALL_BTN_STYLE;
  b.onclick = onclick;
  return b;
}

// Liste des routines enregistrées. Les noms sont mis avec textContent (jamais
// en HTML) : ce sont des textes saisis, donc jamais sous confiance.
function renderRoutines() {
  const box = document.getElementById('routine-list');
  if (!box) return;
  box.innerHTML = '';
  if (!state.routines.length) {
    const p = document.createElement('p');
    p.style.cssText = 'font-size:12px;color:#666;margin-bottom:10px;';
    p.textContent = "Aucune routine pour l'instant. Règle ton tour plus bas, puis enregistre-le ici.";
    box.appendChild(p);
    return;
  }
  state.routines.forEach(r => {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const label = document.createElement('span');
    label.className = 'setting-label';
    label.textContent = (r.id === state.activeRoutineId ? '✓ ' : '') + r.name;
    row.appendChild(label);
    row.appendChild(makeButton('Charger', () => loadRoutine(r.id)));
    row.appendChild(makeButton('✕', () => deleteRoutine(r.id)));
    box.appendChild(row);
  });
}

// ── SUITE D'OBJETS ──
function addSequenceStep() {
  const first = state.selectedObject || state.objects[0];
  if (!first) return;
  state.sequence.push(String(first.id));
  saveSequence();
  renderSequenceEditor();
}

function moveSequenceStep(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= state.sequence.length) return;
  const tmp = state.sequence[i];
  state.sequence[i] = state.sequence[j];
  state.sequence[j] = tmp;
  saveSequence();
  renderSequenceEditor();
}

function removeSequenceStep(i) {
  state.sequence.splice(i, 1);
  saveSequence();
  renderSequenceEditor();
}

function renderSequenceEditor() {
  const box = document.getElementById('sequence-editor');
  if (!box) return;
  box.innerHTML = '';
  state.sequence.forEach((id, i) => {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const num = document.createElement('span');
    num.className = 'setting-value';
    num.style.cssText = 'min-width:24px;text-align:left;';
    num.textContent = (i + 1) + '.';
    const sel = document.createElement('select');
    sel.style.cssText = 'background:#222;color:#fff;border:1px solid #444;border-radius:8px;padding:6px;font-size:13px;flex:1;min-width:0;';
    state.objects.forEach(o => {
      const opt = document.createElement('option');
      opt.value = String(o.id);
      opt.textContent = o.name; // textContent : le nom vient d'un fichier importé
      sel.appendChild(opt);
    });
    sel.value = String(id);
    sel.onchange = () => { state.sequence[i] = sel.value; saveSequence(); };
    row.appendChild(num);
    row.appendChild(sel);
    const up = makeButton('↑', () => moveSequenceStep(i, -1));
    const down = makeButton('↓', () => moveSequenceStep(i, 1));
    if (i === 0) up.style.opacity = '0.3';
    if (i === state.sequence.length - 1) down.style.opacity = '0.3';
    row.appendChild(up);
    row.appendChild(down);
    row.appendChild(makeButton('✕', () => removeSequenceStep(i)));
    box.appendChild(row);
  });
}

// ── DÉMARRAGE ──
// La suite et les routines sont lues tout de suite : la performance peut être
// relancée automatiquement au réveil du téléphone, avant la fin du chargement.
loadRoutines();

// addEventListener (et non window.onload =) pour ne pas écraser celui de state.js,
// qui s'exécute d'abord : les objets importés sont alors déjà chargés.
window.addEventListener('load', () => {
  syncSettingsToggles();
  renderRoutines();
  renderSequenceEditor();
});
