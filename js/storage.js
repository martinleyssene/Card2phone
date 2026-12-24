// ── STORAGE ──
function loadFromStorage() {
  try {
    const objs = localStorage.getItem('mp_objects');
    if (objs) {
      const imported = JSON.parse(objs);
      const importedOnly = imported.filter(o => !o.id.toString().startsWith('default_'));
      state.objects = [...state.objects, ...importedOnly];
    }
    // Taille réelle (le « 100 % ») réglée par l'utilisateur pour les objets par défaut
    const sizes = localStorage.getItem('mp_realsizes');
    if (sizes) {
      const map = JSON.parse(sizes);
      state.objects.forEach(o => {
        if (o.id.toString().startsWith('default_') && map[o.id]) o.realSize = map[o.id];
      });
    }
    // Noms choisis par l'utilisateur pour les objets par défaut
    const names = localStorage.getItem('mp_objnames');
    if (names) {
      const nmap = JSON.parse(names);
      state.objects.forEach(o => {
        if (o.id.toString().startsWith('default_') && typeof nmap[o.id] === 'string') o.name = nmap[o.id];
      });
    }
    const wps = localStorage.getItem('mp_wallpapers');
    if (wps) state.wallpapers = JSON.parse(wps);
    const adj = localStorage.getItem('mp_wpadjust');
    if (adj) {
      const a = JSON.parse(adj);
      if (a && isFinite(a.s) && isFinite(a.x) && isFinite(a.y)) state.wallpaperAdjust = { s: a.s, x: a.x, y: a.y };
    }
    const settings = localStorage.getItem('mp_settings');
    if (settings) state.settings = { ...state.settings, ...JSON.parse(settings) };
    const trigs = localStorage.getItem('mp_triggers');
    if (trigs) {
      const parsed = JSON.parse(trigs);
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length) state.triggers = parsed;
    } else {
      // Ancienne version : un seul déclencheur était enregistré (mp_trigger)
      const oldTrigger = localStorage.getItem('mp_trigger');
      if (oldTrigger) state.triggers = { [oldTrigger]: null };
    }
    const sensorPerm = localStorage.getItem('mp_sensor_permission');
    if (sensorPerm === 'granted') state.sensorPermission = true;
    const phone = localStorage.getItem('mp_phone');
    if (phone) state.phoneModel = phone;
    const finetune = localStorage.getItem('mp_finetune');
    if (finetune !== null) state.wallpaperFineTune = parseInt(finetune);
  } catch(e) {}
  updateWallpaperNames();
}

function saveToStorage() {
  try {
    const importedOnly = state.objects.filter(o => !o.id.toString().startsWith('default_'));
    localStorage.setItem('mp_objects', JSON.stringify(importedOnly));
    // Les objets par défaut ne sont pas enregistrés : on retient seulement leur taille réelle
    const sizeMap = {};
    state.objects.forEach(o => {
      if (o.id.toString().startsWith('default_') && o.realSize) sizeMap[o.id] = o.realSize;
    });
    localStorage.setItem('mp_realsizes', JSON.stringify(sizeMap));
    const nameMap = {};
    state.objects.forEach(o => {
      if (o.id.toString().startsWith('default_') && o.name) nameMap[o.id] = o.name;
    });
    localStorage.setItem('mp_objnames', JSON.stringify(nameMap));
    localStorage.setItem('mp_wallpapers', JSON.stringify(state.wallpapers));
    localStorage.setItem('mp_wpadjust', JSON.stringify(state.wallpaperAdjust));
    localStorage.setItem('mp_settings', JSON.stringify(state.settings));
    localStorage.setItem('mp_triggers', JSON.stringify(state.triggers));
    localStorage.setItem('mp_sensor_permission', state.sensorPermission ? 'granted' : 'denied');
    localStorage.setItem('mp_phone', state.phoneModel);
    localStorage.setItem('mp_finetune', state.wallpaperFineTune);
    localStorage.setItem('mp_selected', state.selectedObject ? state.selectedObject.id : null);
    localStorage.setItem('mp_size', document.getElementById('size-slider').value);
    localStorage.setItem('mp_speed', document.getElementById('speed-slider').value);
    localStorage.setItem('mp_exitspeed', document.getElementById('exit-speed-slider').value);
    return true;
  } catch(e) {
    return false; // typiquement : stockage plein
  }
}
