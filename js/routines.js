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

const TOGGLE_KEYS = ['parallax', 'vibration', 'sound', 'wakelock', 'zoomLock'];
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
  // Les routines anciennes n'ont pas les réglages de répétition : valeurs par défaut
  if (cfg.settings) state.settings = { ...state.settings, repeatCount: 1, repeatUntil: 'count', ...cfg.settings };
  setSlider('size-slider', 'size-val', cfg.size, '%');
  setSlider('speed-slider', 'speed-val', cfg.speed, 'ms');
  setSlider('exit-speed-slider', 'exit-speed-val', cfg.exitSpeed, 'ms');
  setSlider('exit-threshold-slider', 'exit-threshold-val', state.settings.exitThreshold, '%');
  syncSettingsToggles();
  updateRepeatUI();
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
    // Toucher la ligne ouvre la page de détail de la routine
    row.style.cursor = 'pointer';
    row.onclick = () => openRoutinePage(r.id);
    const chevron = document.createElement('span');
    chevron.className = 'setting-value';
    chevron.style.minWidth = '0';
    chevron.textContent = '›';
    row.appendChild(label);
    row.appendChild(chevron);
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

// ── RÉPÉTITIONS DE LA SUITE ──
function updateRepeatUI() {
  const count = Math.max(1, parseInt(state.settings.repeatCount) || 1);
  const val = document.getElementById('repeat-count-val');
  if (val) val.textContent = count + '×';
  const btn = document.getElementById('repeat-loop-btn');
  const byTrigger = state.settings.repeatUntil === 'trigger';
  if (btn) btn.textContent = byTrigger ? 'Un autre déclencheur' : 'Nombre de fois';
  // Le nombre de répétitions ne sert qu'en mode « Nombre de fois »
  const row = (val && val.parentElement) || null;
  if (row) row.style.display = byTrigger ? 'none' : '';
}

function changeRepeatCount(delta) {
  const cur = Math.max(1, parseInt(state.settings.repeatCount) || 1);
  state.settings.repeatCount = Math.min(20, Math.max(1, cur + delta));
  updateRepeatUI();
  saveToStorage();
}

function toggleRepeatUntil() {
  state.settings.repeatUntil = state.settings.repeatUntil === 'trigger' ? 'count' : 'trigger';
  updateRepeatUI();
  saveToStorage();
}

// ── PAGE DE DÉTAIL D'UNE ROUTINE ──
// S'ouvre en touchant le nom d'une routine : résume tout ce qu'elle contient
// (objets et ordre, déclencheurs, réglages) et permet de la lancer directement.
// Tout est construit avec textContent : les noms sont des textes saisis ou des
// noms de fichiers importés, donc jamais sous confiance.
const OPTION_LABELS = {
  parallax: 'Parallaxe',
  vibration: 'Vibration',
  sound: 'Son',
  wakelock: 'Écran toujours allumé',
  zoomLock: 'Verrouiller le zoom'
};

function findObject(id) {
  if (id === null || id === undefined) return null;
  return state.objects.find(o => String(o.id) === String(id)) || null;
}

// Titre de section + bloc sombre, renvoie le bloc où ajouter des lignes
function makeSection(box, title) {
  const t = document.createElement('p');
  t.className = 'section-title';
  t.style.marginTop = '18px';
  t.textContent = title;
  box.appendChild(t);
  const block = document.createElement('div');
  block.className = 'settings-block';
  box.appendChild(block);
  return block;
}

// Ligne « libellé ........ valeur »
function infoRow(block, label, value) {
  const row = document.createElement('div');
  row.className = 'setting-row';
  const l = document.createElement('span');
  l.className = 'setting-label';
  l.textContent = label;
  const v = document.createElement('span');
  v.className = 'setting-value';
  v.style.minWidth = '0';
  v.textContent = value;
  row.appendChild(l);
  row.appendChild(v);
  block.appendChild(row);
}

// Ligne « libellé ........ miniature + nom de l'objet »
function objectRow(block, label, obj, text) {
  const row = document.createElement('div');
  row.className = 'setting-row';
  const l = document.createElement('span');
  l.className = 'setting-label';
  l.textContent = label;
  const right = document.createElement('div');
  right.style.cssText = 'display:flex;align-items:center;gap:8px;min-width:0;';
  if (obj) {
    const img = document.createElement('img');
    img.src = obj.src;
    img.alt = obj.name;
    img.style.cssText = 'height:36px;width:26px;object-fit:contain;border-radius:3px;background:#1a1a1a;';
    right.appendChild(img);
  }
  const name = document.createElement('span');
  name.style.cssText = 'font-size:14px;color:#ccc;';
  name.textContent = text;
  right.appendChild(name);
  row.appendChild(l);
  row.appendChild(right);
  block.appendChild(row);
}

function renderRoutinePage(r) {
  const box = document.getElementById('routine-page-content');
  if (!box) return;
  box.innerHTML = '';
  const cfg = r.config || {};
  const seq = cfg.sequence || [];
  const trig = cfg.triggers || {};
  const settings = cfg.settings || {};
  const defaultObj = findObject(cfg.selectedObject);

  const title = document.createElement('h1');
  title.style.cssText = 'font-size:26px;font-weight:700;margin-bottom:6px;';
  title.textContent = r.name;
  box.appendChild(title);
  const sub = document.createElement('p');
  sub.className = 'subtitle';
  sub.style.marginBottom = '14px';
  sub.textContent = seq.length
    ? 'Suite de ' + seq.length + ' objet' + (seq.length > 1 ? 's' : '')
    : 'Un objet par déclencheur';
  box.appendChild(sub);

  const go = document.createElement('button');
  go.textContent = 'Lancer la routine ▶';
  go.style.cssText = 'width:100%;padding:18px;background:#fff;color:#000;border:none;border-radius:14px;font-size:17px;font-weight:600;';
  go.onclick = () => launchRoutine(r.id);
  box.appendChild(go);

  // Objets, dans l'ordre (si la routine a une suite)
  if (seq.length) {
    const block = makeSection(box, "Objets, dans l'ordre d'apparition");
    seq.forEach((id, i) => {
      const o = findObject(id);
      objectRow(block, (i + 1) + '.', o, o ? o.name : 'Objet introuvable');
    });
    const note = document.createElement('p');
    note.style.cssText = 'font-size:12px;color:#666;margin-top:10px;';
    note.textContent = "À chaque apparition, l'objet suivant de la liste arrive ; après le dernier, on recommence au premier.";
    block.appendChild(note);
    if (settings.repeatUntil === 'trigger') {
      infoRow(block, "Répéter jusqu'à", 'Un autre déclencheur');
    } else {
      const rc = Math.max(1, parseInt(settings.repeatCount) || 1);
      infoRow(block, 'Répétitions par objet', rc + '×');
    }
  }

  // Déclencheurs (et l'objet de chacun s'il n'y a pas de suite)
  const tblock = makeSection(box, seq.length ? 'Déclencheurs' : 'Déclencheurs et objets');
  const keys = TRIGGER_ORDER.filter(k => k in trig);
  keys.forEach(key => {
    if (seq.length) {
      infoRow(tblock, TRIGGER_LABELS[key], 'Objet suivant de la suite');
    } else {
      const assigned = findObject(trig[key]);
      const obj = assigned || defaultObj;
      const text = obj ? (assigned ? obj.name : obj.name + ' (objet sélectionné)') : 'Objet introuvable';
      objectRow(tblock, TRIGGER_LABELS[key], obj, text);
    }
  });
  if (!keys.length) infoRow(tblock, 'Aucun déclencheur', '—');

  // Réglages
  const sblock = makeSection(box, 'Réglages');
  infoRow(sblock, 'Objet sélectionné', defaultObj ? defaultObj.name : 'Aucun');
  infoRow(sblock, 'Taille', cfg.size != null ? cfg.size + ' %' : '—');
  infoRow(sblock, "Vitesse d'apparition", cfg.speed != null ? cfg.speed + ' ms' : '—');
  infoRow(sblock, 'Vitesse de sortie', cfg.exitSpeed != null ? cfg.exitSpeed + ' ms' : '—');
  infoRow(sblock, 'Seuil de sortie', settings.exitThreshold != null ? settings.exitThreshold + ' %' : '—');
  Object.keys(OPTION_LABELS).forEach(key => {
    infoRow(sblock, OPTION_LABELS[key], settings[key] ? 'Activé' : 'Désactivé');
  });
  const wpNote = document.createElement('p');
  wpNote.style.cssText = 'font-size:12px;color:#666;margin-top:10px;';
  wpNote.textContent = "Le fond d'écran et le modèle de téléphone ne sont pas enregistrés dans la routine : ce sont ceux de l'appareil.";
  sblock.appendChild(wpNote);

  // Actions
  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:10px;margin:18px 0 30px;';
  const edit = makeButton('Charger pour modifier', () => { loadRoutine(r.id); closeRoutinePage(); });
  const del = makeButton('Supprimer', () => {
    deleteRoutine(r.id);
    if (!state.routines.some(x => x.id === r.id)) closeRoutinePage();
  });
  edit.style.flex = '1';
  edit.style.padding = '12px';
  del.style.flex = '1';
  del.style.padding = '12px';
  actions.appendChild(edit);
  actions.appendChild(del);
  box.appendChild(actions);
}

function openRoutinePage(id) {
  const r = state.routines.find(x => x.id === id);
  const page = document.getElementById('routine-page');
  if (!r || !page) return;
  renderRoutinePage(r);
  page.style.display = 'block';
  page.scrollTop = 0;
}

function closeRoutinePage() {
  const page = document.getElementById('routine-page');
  if (page) page.style.display = 'none';
}

// « Lancer la routine » : applique tous ses réglages, puis ouvre la page où on
// fait le tour (même chose qu'un clic sur « Lancer la performance »).
function launchRoutine(id) {
  const r = state.routines.find(x => x.id === id);
  if (!r) return;
  loadRoutine(id);
  closeRoutinePage();
  // Routine sans objet sélectionné retrouvé : on prend le premier objet de la suite
  if (!state.selectedObject) {
    const first = findObject((r.config.sequence || [])[0]) || state.objects[0];
    if (first) selectObject(first);
  }
  launch();
}

// ── DÉMARRAGE ──
// La suite et les routines sont lues tout de suite : la performance peut être
// relancée automatiquement au réveil du téléphone, avant la fin du chargement.
loadRoutines();

// addEventListener (et non window.onload =) pour ne pas écraser celui de state.js,
// qui s'exécute d'abord : les objets importés sont alors déjà chargés.
window.addEventListener('load', () => {
  syncSettingsToggles();
  updateRepeatUI();
  renderRoutines();
  renderSequenceEditor();
});
