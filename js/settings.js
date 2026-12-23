// ── TOGGLES ──
function toggleSetting(el) {
  el.classList.toggle('on');
  const key = el.id.replace('toggle-', '');
  state.settings[key] = el.classList.contains('on');
  if ((key === 'parallax') && state.settings[key] && !state.sensorPermission) {
    requestSensorPermissions();
  }
  saveToStorage();
}

// Garde le toggle "Capteurs" (et le message d'avertissement) synchronisés
// avec l'état réel de la permission, quel que soit le chemin par lequel elle
// a été accordée (toggle Capteurs, toggle Parallaxe, ou choix du déclencheur "Shake").
function syncSensorsToggleUI() {
  const toggle = document.getElementById('toggle-sensors');
  const hint = document.getElementById('sensors-hint');
  if (toggle) toggle.classList.toggle('on', state.sensorPermission);
  if (hint) hint.style.display = state.sensorPermission ? 'none' : 'block';
  if (typeof updateTriggerHint === 'function') updateTriggerHint();
}

function toggleSensors(el) {
  if (state.sensorPermission) {
    state.sensorPermission = false;
    saveToStorage();
    syncSensorsToggleUI();
    return;
  }
  requestSensorPermissions().then(() => {
    saveToStorage();
    syncSensorsToggleUI();
  });
}

// ── VERROUILLAGE : ZONE DE DÉVERROUILLAGE ──
function onUnlockZoneChange() {
  const sel = document.getElementById('unlock-zone-select');
  if (!sel) return;
  state.settings.unlockZone = sel.value;
  saveToStorage();
}

// ── SEUIL DE SORTIE ──
function updateExitThreshold(val) {
  state.settings.exitThreshold = parseInt(val);
  document.getElementById('exit-threshold-val').textContent = val + '%';
  saveToStorage();
}

// ── DÉCLENCHEURS ──
// Plusieurs déclencheurs peuvent être actifs en même temps. Chacun peut avoir
// son propre objet (sinon, c'est l'objet sélectionné qui apparaît).
const TRIGGER_LABELS = {
  'shake': 'Shake',
  'tap-tl': 'Coin haut gauche',
  'tap-tr': 'Coin haut droit',
  'tap-bl': 'Coin bas gauche',
  'tap-br': 'Coin bas droit',
  'tap-center': 'Centre'
};
const TRIGGER_ORDER = ['shake', 'tap-tl', 'tap-tr', 'tap-bl', 'tap-br', 'tap-center'];

function setupTriggerButtons() {
  document.querySelectorAll('.trigger-btn').forEach(btn => {
    const key = btn.dataset.trigger;
    btn.classList.toggle('selected', key in state.triggers);
    btn.onclick = () => {
      if (key in state.triggers) {
        // Il faut toujours garder au moins un déclencheur actif
        if (Object.keys(state.triggers).length <= 1) {
          alert('Garde au moins un déclencheur actif.');
          return;
        }
        delete state.triggers[key];
      } else {
        state.triggers[key] = null;
        if (key === 'shake' && !state.sensorPermission) {
          requestSensorPermissions();
        }
      }
      btn.classList.toggle('selected', key in state.triggers);
      renderTriggerObjects();
      updateTriggerHint();
      saveToStorage();
    };
  });
  renderTriggerObjects();
  updateTriggerHint();
}

// Liste « Objet pour chaque déclencheur » : une ligne par déclencheur actif.
function renderTriggerObjects() {
  const box = document.getElementById('trigger-objects');
  if (!box) return;
  box.innerHTML = '';
  const keys = TRIGGER_ORDER.filter(k => k in state.triggers);
  if (!keys.length) return;
  const title = document.createElement('p');
  title.className = 'section-title';
  title.style.margin = '14px 0 4px';
  title.textContent = 'Objet pour chaque déclencheur';
  box.appendChild(title);
  keys.forEach(key => {
    const row = document.createElement('div');
    row.className = 'setting-row';
    const label = document.createElement('span');
    label.className = 'setting-label';
    label.textContent = TRIGGER_LABELS[key];
    const sel = document.createElement('select');
    sel.style.cssText = 'background:#222;color:#fff;border:1px solid #444;border-radius:8px;padding:6px;font-size:13px;flex:1;max-width:180px';
    const def = document.createElement('option');
    def.value = '';
    def.textContent = 'Objet sélectionné';
    sel.appendChild(def);
    state.objects.forEach(o => {
      const opt = document.createElement('option');
      opt.value = String(o.id);
      // textContent : le nom vient du fichier importé, donc jamais sous confiance
      opt.textContent = o.name;
      sel.appendChild(opt);
    });
    const assigned = state.triggers[key];
    sel.value = (assigned === null || assigned === undefined) ? '' : String(assigned);
    sel.onchange = () => {
      state.triggers[key] = sel.value === '' ? null : sel.value;
      saveToStorage();
    };
    row.appendChild(label);
    row.appendChild(sel);
    box.appendChild(row);
  });
}

// Avertissement si le shake est actif sans l'autorisation des capteurs.
function updateTriggerHint() {
  const hint = document.getElementById('trigger-hint');
  if (!hint) return;
  const usesShake = 'shake' in state.triggers;
  if (usesShake && !state.sensorPermission) {
    const onlyShake = Object.keys(state.triggers).length === 1;
    hint.style.display = 'block';
    hint.textContent = '⚠️ Le shake a besoin de l\'autorisation des capteurs (réglage « Capteurs »). Sans elle, il ne marchera pas' +
      (onlyShake ? ' : le toucher au centre sera ajouté automatiquement au lancement pour que l\'objet puisse apparaître.' : '.');
  } else {
    hint.style.display = 'none';
  }
}
