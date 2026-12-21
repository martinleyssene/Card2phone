// ── ROUTINES ──
// Une routine = un « tour enregistré » : une copie des réglages (objet,
// déclencheurs, suite d'objets, taille, vitesses, options) qu'on nomme et
// qu'on recharge en un tap. Elle retient les objets par leur identifiant, sans
// recopier les images (ça saturerait vite le stockage du téléphone).
// Elle peut aussi contenir une « suite d'objets » : une liste d'étapes, chacune
// avec son objet et son propre nombre de répétitions. Tout se crée et se modifie
// dans la page de la routine (menu Routines).

state.sequence = [];          // étapes { id, count } de la routine lancée (vide = pas de suite)
state.routines = [];          // [{ id, name, config }]
state.activeRoutineId = null; // dernière routine chargée ou enregistrée

const TOGGLE_KEYS = ['parallax', 'vibration', 'sound', 'wakelock', 'readyMode', 'lockMode', 'zoomLock'];
const SMALL_BTN_STYLE = 'background:#222;color:#fff;border:none;padding:6px 10px;border-radius:8px;font-size:13px';
const SELECT_STYLE = 'background:#222;color:#fff;border:1px solid #444;border-radius:8px;padding:6px;font-size:13px;';

// Une étape = { id: objet, count: nombre de fois de suite (1 à 99) ou 'trigger',
// triggers: déclencheurs qui la font apparaître (plusieurs possibles ; liste vide = tous) }.
// count 'trigger' = l'objet réapparaît jusqu'à ce qu'on utilise un autre déclencheur.
// Accepte aussi les anciens formats (liste d'ids ; un seul déclencheur 'trigger').
function normalizeSteps(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.map(s => {
    if (s && typeof s === 'object') {
      const c = s.count === 'trigger' ? 'trigger' : Math.min(99, Math.max(1, parseInt(s.count) || 1));
      const raw = Array.isArray(s.triggers) ? s.triggers : (s.trigger ? [s.trigger] : []);
      const t = TRIGGER_ORDER.filter(k => raw.includes(k));
      return { id: String(s.id), count: c, triggers: t };
    }
    return { id: String(s), count: 1, triggers: [] };
  });
}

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
    state.routines.forEach(x => { x.config.sequence = normalizeSteps(x.config.sequence); });
    const s = JSON.parse(localStorage.getItem('mp_sequence') || '[]');
    state.sequence = normalizeSteps(s);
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
  const unlockSel = document.getElementById('unlock-zone-select');
  if (unlockSel) unlockSel.value = state.settings.unlockZone || 'tap-tl';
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
    sequence: JSON.parse(JSON.stringify(state.sequence)),
    selectedObject: state.selectedObject ? String(state.selectedObject.id)
      : (state.objects[0] ? String(state.objects[0].id) : null),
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
  state.sequence = normalizeSteps(cfg.sequence)
    .filter(s => state.objects.some(o => String(o.id) === s.id));
  // Déclencheurs réellement actifs avec une suite : ceux cochés dans les étapes, plus
  // ceux de la routine seulement si une étape n'en a choisi aucun (elle les accepte tous).
  if (state.sequence.length) {
    const eff = {};
    state.sequence.forEach(s => s.triggers.forEach(k => { eff[k] = null; }));
    const anyAll = state.sequence.some(s => !s.triggers.length);
    if (anyAll || !Object.keys(eff).length) Object.keys(state.triggers).forEach(k => { eff[k] = null; });
    state.triggers = eff;
  }
  if (cfg.settings) state.settings = { ...state.settings, ...cfg.settings };
  setSlider('size-slider', 'size-val', cfg.size, '%');
  setSlider('speed-slider', 'speed-val', cfg.speed, 'ms');
  setSlider('exit-speed-slider', 'exit-speed-val', cfg.exitSpeed, 'ms');
  setSlider('exit-threshold-slider', 'exit-threshold-val', state.settings.exitThreshold, '%');
  syncSettingsToggles();
  setupTriggerButtons();
  const found = cfg.selectedObject
    ? state.objects.find(o => String(o.id) === String(cfg.selectedObject))
    : null;
  if (found) selectObject(found); else renderObjects();
  saveToStorage();
  saveSequence();
}

// ── ROUTINES : ACTIONS ──
// Nouvelle routine : réglages actuels de l'appli, sans suite d'objets. Elle s'ouvre
// aussitôt dans la page de la routine pour la compléter.
function createRoutine() {
  let n = state.routines.length + 1;
  let name = 'Routine ' + n;
  while (state.routines.some(r => r.name === name)) { n++; name = 'Routine ' + n; }
  const config = currentConfig();
  config.sequence = [];
  const r = { id: 'r' + Date.now(), name: name, config: config };
  state.routines.push(r);
  saveRoutines();
  renderRoutines();
  openRoutinePage(r.id);
}

// Redemande l'autorisation des capteurs si le shake ou le parallaxe en ont besoin et
// qu'elle n'a pas encore été donnée. À appeler directement depuis un clic (iOS
// n'affiche la demande que dans ce cas).
function ensureSensors() {
  const needs = ('shake' in state.triggers) || state.settings.parallax;
  if (needs && !state.sensorPermission) return requestSensorPermissions();
  return Promise.resolve();
}

// Lancement « normal » (bouton du bas) : pas de suite d'objets, ce sont les
// réglages de la page qui comptent.
async function launchManual() {
  state.sequence = [];
  saveSequence();
  // Page principale : un seul objet (celui sélectionné) pour tous les déclencheurs.
  // Les objets par déclencheur se règlent maintenant dans les routines.
  Object.keys(state.triggers).forEach(k => { state.triggers[k] = null; });
  saveToStorage();
  state.activeRoutineId = null;
  saveRoutines();
  renderRoutines();
  await ensureSensors();
  launch();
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
    p.textContent = "Aucune routine pour l'instant. Touche « + Nouvelle routine » pour en créer une.";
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

// ── PAGE D'UNE ROUTINE (création et modification) ──
// S'ouvre en touchant le nom d'une routine ou « + Nouvelle routine ». On y change
// le nom, les étapes (objet + répétitions de chacune), les déclencheurs, et on la
// lance. Chaque modification est enregistrée tout de suite.
// Tout est construit avec textContent : les noms sont des textes saisis ou des
// noms de fichiers importés, donc jamais sous confiance.
const OPTION_LABELS = {
  parallax: 'Parallaxe',
  vibration: 'Vibration',
  sound: 'Son',
  wakelock: 'Écran toujours allumé',
  readyMode: 'Page « Prêt » avant le tour',
  lockMode: 'Verrouillage avant le tour',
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

// Liste déroulante d'objets. defaultLabel : si fourni, ajoute un choix vide (« … »).
// Les noms sont mis avec textContent : ils viennent de fichiers importés.
function objectSelect(value, defaultLabel, onchange) {
  const sel = document.createElement('select');
  sel.style.cssText = SELECT_STYLE + 'flex:1;min-width:0;';
  if (defaultLabel) {
    const def = document.createElement('option');
    def.value = '';
    def.textContent = defaultLabel;
    sel.appendChild(def);
  }
  state.objects.forEach(o => {
    const opt = document.createElement('option');
    opt.value = String(o.id);
    opt.textContent = o.name;
    sel.appendChild(opt);
  });
  const v = (value === null || value === undefined) ? '' : String(value);
  if (v !== '' && !findObject(v)) {
    const missing = document.createElement('option');
    missing.value = v;
    missing.textContent = 'Objet introuvable';
    sel.appendChild(missing);
  }
  sel.value = v;
  sel.onchange = () => onchange(sel.value);
  return sel;
}

function smallNote(parent, text) {
  const p = document.createElement('p');
  p.style.cssText = 'font-size:12px;color:#666;margin:10px 0 0;';
  p.textContent = text;
  parent.appendChild(p);
}

function renderRoutinePage(r) {
  const box = document.getElementById('routine-page-content');
  const page = document.getElementById('routine-page');
  if (!box) return;
  const scroll = page ? page.scrollTop : 0;
  box.innerHTML = '';
  const cfg = r.config;
  cfg.triggers = cfg.triggers || {};
  cfg.sequence = normalizeSteps(cfg.sequence);
  cfg.settings = cfg.settings || {};
  const steps = cfg.sequence;
  // Après chaque modification : enregistre et redessine la page
  const refresh = () => { saveRoutines(); renderRoutines(); renderRoutinePage(r); };

  // Nom (modifiable)
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.maxLength = 40;
  nameInput.value = r.name;
  nameInput.style.cssText = 'width:100%;box-sizing:border-box;background:#111;color:#fff;border:1px solid #333;border-radius:10px;padding:12px;font-size:20px;font-weight:700;margin-bottom:6px;';
  nameInput.onchange = () => {
    const v = nameInput.value.trim().slice(0, 40);
    if (v) { r.name = v; saveRoutines(); renderRoutines(); } else { nameInput.value = r.name; }
  };
  box.appendChild(nameInput);
  const sub = document.createElement('p');
  sub.className = 'subtitle';
  sub.style.marginBottom = '14px';
  sub.textContent = steps.length
    ? 'Suite de ' + steps.length + ' étape' + (steps.length > 1 ? 's' : '')
    : 'Sans suite : un objet par déclencheur';
  box.appendChild(sub);

  const go = document.createElement('button');
  go.textContent = 'Lancer la routine ▶';
  go.style.cssText = 'width:100%;padding:18px;background:#fff;color:#000;border:none;border-radius:14px;font-size:17px;font-weight:600;';
  go.onclick = () => launchRoutine(r.id);
  box.appendChild(go);

  // ── Étapes : objet + répétitions propres à chacune ──
  const sblock = makeSection(box, "Objets, dans l'ordre d'apparition");
  steps.forEach((step, i) => {
    const card = document.createElement('div');
    card.style.cssText = 'padding:10px 0;border-bottom:1px solid #222;';

    const top = document.createElement('div');
    top.style.cssText = 'display:flex;align-items:center;gap:6px;';
    const num = document.createElement('span');
    num.className = 'setting-value';
    num.style.cssText = 'min-width:24px;text-align:left;';
    num.textContent = (i + 1) + '.';
    top.appendChild(num);
    const obj = findObject(step.id);
    if (obj) {
      const img = document.createElement('img');
      img.src = obj.src;
      img.alt = obj.name;
      img.style.cssText = 'height:36px;width:26px;object-fit:contain;border-radius:3px;background:#1a1a1a;';
      top.appendChild(img);
    }
    top.appendChild(objectSelect(step.id, null, v => { step.id = v; refresh(); }));
    const up = makeButton('↑', () => {
      if (i === 0) return;
      [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]];
      refresh();
    });
    const down = makeButton('↓', () => {
      if (i === steps.length - 1) return;
      [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]];
      refresh();
    });
    if (i === 0) up.style.opacity = '0.3';
    if (i === steps.length - 1) down.style.opacity = '0.3';
    top.appendChild(up);
    top.appendChild(down);
    top.appendChild(makeButton('✕', () => { steps.splice(i, 1); refresh(); }));
    card.appendChild(top);

    // Répétitions de CETTE étape
    const rep = document.createElement('div');
    rep.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:8px;padding-left:30px;';
    const byTrigger = step.count === 'trigger';
    if (!byTrigger) {
      const lab = document.createElement('span');
      lab.style.cssText = 'font-size:13px;color:#999;';
      lab.textContent = 'Répéter';
      const minus = makeButton('−', () => { if (step.count > 1) { step.count--; refresh(); } });
      const val = document.createElement('span');
      val.style.cssText = 'min-width:34px;text-align:center;font-size:15px;color:#fff;';
      val.textContent = step.count + '×';
      const plus = makeButton('+', () => { if (step.count < 99) { step.count++; refresh(); } });
      rep.appendChild(lab);
      rep.appendChild(minus);
      rep.appendChild(val);
      rep.appendChild(plus);
    }
    const until = makeButton("Jusqu'à un autre déclencheur", () => {
      step.count = byTrigger ? 1 : 'trigger';
      refresh();
    });
    if (byTrigger) until.style.cssText = SMALL_BTN_STYLE + ';background:#fff;color:#000;font-weight:600;';
    rep.appendChild(until);
    card.appendChild(rep);

    // Déclencheurs de CETTE étape : plusieurs possibles. Aucun coché = tous.
    const trow = document.createElement('div');
    trow.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-top:8px;padding-left:30px;';
    const tl = document.createElement('span');
    tl.style.cssText = 'font-size:13px;color:#999;width:100%;';
    tl.textContent = step.triggers.length ? 'Apparaît avec :' : 'Apparaît avec : tous les déclencheurs (coche pour choisir)';
    trow.appendChild(tl);
    TRIGGER_ORDER.forEach(k => {
      const on = step.triggers.includes(k);
      const chip = makeButton(TRIGGER_LABELS[k], () => {
        step.triggers = on ? step.triggers.filter(x => x !== k) : step.triggers.concat(k);
        refresh();
      });
      if (on) chip.style.cssText = SMALL_BTN_STYLE + ';background:#fff;color:#000;font-weight:600;';
      trow.appendChild(chip);
    });
    card.appendChild(trow);
    sblock.appendChild(card);
  });
  const add = makeButton('+ Ajouter une étape', () => {
    const last = steps[steps.length - 1];
    const first = (last && last.id) || cfg.selectedObject || (state.objects[0] && state.objects[0].id);
    if (first === undefined || first === null) return;
    steps.push({ id: String(first), count: 1 });
    refresh();
  });
  add.style.cssText = 'width:100%;padding:12px;background:#222;color:#fff;border:none;border-radius:10px;font-size:14px;margin-top:10px;';
  sblock.appendChild(add);
  smallNote(sblock, steps.length
    ? "Chaque apparition compte pour une répétition : avec « 3× », l'objet apparaît 3 fois de suite, puis l'étape suivante arrive. Avec « Jusqu'à un autre déclencheur », il réapparaît tant que tu utilises le même déclencheur, et l'étape suivante arrive dès que tu en utilises un autre. L'ordre n'est pas obligatoire : chaque déclencheur fait apparaître la première étape de la liste qui l'accepte et qui n'a pas fini ses répétitions. Exemple : carte avec le coin haut gauche, pièce avec le shake. Le coin donne la carte, le shake la pièce, dans l'ordre que tu veux, et le coin redonne la carte. Quand toutes les étapes d'un déclencheur ont fini, elles recommencent."
    : "Sans étape, chaque déclencheur fait apparaître l'objet choisi plus bas. Ajoute des étapes pour enchaîner plusieurs objets.");

  // ── Déclencheurs ──
  const tblock = makeSection(box, steps.length ? 'Déclencheurs des étapes sans choix' : 'Déclencheurs');
  const chips = document.createElement('div');
  chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;';
  TRIGGER_ORDER.forEach(key => {
    const on = key in cfg.triggers;
    const chip = makeButton(TRIGGER_LABELS[key], () => {
      if (key in cfg.triggers) {
        if (Object.keys(cfg.triggers).length <= 1) { alert('Garde au moins un déclencheur actif.'); return; }
        delete cfg.triggers[key];
      } else {
        cfg.triggers[key] = null;
        if (key === 'shake' && !state.sensorPermission) requestSensorPermissions();
      }
      refresh();
    });
    chip.style.padding = '8px 12px';
    if (on) chip.style.cssText = SMALL_BTN_STYLE + ';padding:8px 12px;background:#fff;color:#000;font-weight:600;';
    chips.appendChild(chip);
  });
  tblock.appendChild(chips);
  if (!steps.length) {
    // Sans suite : l'objet de chaque déclencheur (ou l'objet par défaut)
    const defRow = document.createElement('div');
    defRow.className = 'setting-row';
    defRow.style.marginTop = '10px';
    const defLabel = document.createElement('span');
    defLabel.className = 'setting-label';
    defLabel.textContent = 'Objet par défaut';
    defRow.appendChild(defLabel);
    defRow.appendChild(objectSelect(cfg.selectedObject, null, v => { cfg.selectedObject = v; saveRoutines(); }));
    tblock.appendChild(defRow);
    TRIGGER_ORDER.filter(k => k in cfg.triggers).forEach(key => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      const l = document.createElement('span');
      l.className = 'setting-label';
      l.textContent = TRIGGER_LABELS[key];
      row.appendChild(l);
      row.appendChild(objectSelect(cfg.triggers[key], 'Objet par défaut', v => {
        cfg.triggers[key] = v === '' ? null : v;
        saveRoutines();
      }));
      tblock.appendChild(row);
    });
  } else {
    smallNote(tblock, "Ces déclencheurs servent aux étapes pour lesquelles tu n'as coché aucun déclencheur. Les déclencheurs cochés dans une étape sont activés automatiquement.");
  }

  // ── Réglages (copiés depuis ceux de l'appli) ──
  const gblock = makeSection(box, 'Réglages');
  const settings = cfg.settings;
  // Valeurs de départ si la routine n'en a pas encore (ancienne routine)
  const curCfg = currentConfig();
  if (cfg.size == null) cfg.size = curCfg.size;
  if (cfg.speed == null) cfg.speed = curCfg.speed;
  if (cfg.exitSpeed == null) cfg.exitSpeed = curCfg.exitSpeed;
  if (settings.exitThreshold == null) settings.exitThreshold = 80;
  const sliderRow = (label, min, max, value, suffix, onSet) => {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const l = document.createElement('span');
    l.className = 'setting-label';
    l.textContent = label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = min;
    input.max = max;
    input.value = value;
    const v = document.createElement('span');
    v.className = 'setting-value';
    v.textContent = value + suffix;
    input.oninput = () => { v.textContent = input.value + suffix; };
    input.onchange = () => { onSet(input.value); saveRoutines(); };
    row.appendChild(l);
    row.appendChild(input);
    row.appendChild(v);
    gblock.appendChild(row);
  };
  sliderRow('Taille', 10, 250, cfg.size, '%', v => { cfg.size = v; });
  sliderRow("Vitesse d'apparition", 50, 1000, cfg.speed, 'ms', v => { cfg.speed = v; });
  sliderRow('Vitesse de sortie', 50, 1000, cfg.exitSpeed, 'ms', v => { cfg.exitSpeed = v; });
  sliderRow('Seuil de sortie', 50, 95, settings.exitThreshold, '%', v => { settings.exitThreshold = parseInt(v); });
  Object.keys(OPTION_LABELS).forEach(key => {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const l = document.createElement('span');
    l.className = 'setting-label';
    l.textContent = OPTION_LABELS[key];
    const tog = document.createElement('div');
    tog.className = 'toggle' + (settings[key] ? ' on' : '');
    tog.onclick = () => {
      settings[key] = !settings[key];
      saveRoutines();
      renderRoutinePage(r); // la zone de déverrouillage apparaît ou disparaît avec le verrouillage
    };
    row.appendChild(l);
    row.appendChild(tog);
    gblock.appendChild(row);
  });
  if (settings.lockMode) {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const l = document.createElement('span');
    l.className = 'setting-label';
    l.textContent = 'Toucher pour déverrouiller';
    const sel = document.createElement('select');
    sel.style.cssText = SELECT_STYLE + 'max-width:170px;';
    TRIGGER_ORDER.filter(k => k !== 'shake').forEach(k => {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = TRIGGER_LABELS[k];
      sel.appendChild(opt);
    });
    sel.value = settings.unlockZone || 'tap-tl';
    sel.onchange = () => { settings.unlockZone = sel.value; saveRoutines(); };
    row.appendChild(l);
    row.appendChild(sel);
    gblock.appendChild(row);
  }
  smallNote(gblock, "Ces réglages sont propres à cette routine : les changer ici ne touche pas aux réglages de la page principale. Le fond d'écran et le modèle de téléphone ne sont pas enregistrés dans la routine : ce sont ceux de l'appareil.");

  // ── Supprimer ──
  const del = makeButton('Supprimer cette routine', () => {
    deleteRoutine(r.id);
    if (!state.routines.some(x => x.id === r.id)) closeRoutinePage();
  });
  del.style.cssText = 'width:100%;padding:12px;background:#2a1414;color:#ff6b6b;border:none;border-radius:10px;font-size:14px;margin:22px 0 30px;';
  box.appendChild(del);

  if (page) page.scrollTop = scroll;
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
async function launchRoutine(id) {
  const r = state.routines.find(x => x.id === id);
  if (!r) return;
  applyConfig(r.config);
  // Shake ou parallaxe sans autorisation : on la redemande maintenant
  await ensureSensors();
  state.activeRoutineId = id;
  saveRoutines();
  renderRoutines();
  closeRoutinePage();
  // Pas d'objet sélectionné retrouvé : on prend le premier objet de la suite
  if (!state.selectedObject) {
    const firstStep = state.sequence[0];
    const first = (firstStep && findObject(firstStep.id)) || state.objects[0];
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
  renderRoutines();
});
