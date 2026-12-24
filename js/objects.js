// ── OBJETS ──
function renderObjects() {
  const grid = document.getElementById('objects-grid');
  grid.innerHTML = '';
  state.objects.forEach(obj => {
    const div = document.createElement('div');
    div.className = 'object-item' + (state.selectedObject?.id === obj.id ? ' selected' : '');
    div.onclick = () => selectObject(obj);
    // Construit via le DOM (et non par concaténation de chaîne HTML) : obj.name
    // vient du nom du fichier importé, choisi par qui a créé ce fichier, donc
    // jamais sous confiance. .alt échappe automatiquement son contenu, alors
    // qu'une interpolation dans innerHTML permettait d'y glisser un attribut
    // événementiel exécutable (ex: un nom de fichier contenant
    // "" onerror="..."") qui se serait exécuté à chaque réouverture de l'app.
    const img = document.createElement('img');
    img.src = obj.src;
    img.alt = obj.name;
    // Image illisible (import raté d'une ancienne version) : on le dit, et un toucher
    // propose de la supprimer au lieu de laisser un cadre cassé.
    img.onerror = () => {
      div.innerHTML = '';
      div.style.cssText = 'font-size:11px;color:#c66;text-align:center;padding:6px;';
      div.textContent = 'Image illisible — toucher pour supprimer';
      div.onclick = () => deleteObject(obj.id);
    };
    div.appendChild(img);
    grid.appendChild(div);
  });
  const addBtn = document.createElement('div');
  addBtn.className = 'object-item add-btn';
  addBtn.onclick = importObject;
  addBtn.textContent = '+';
  grid.appendChild(addBtn);
  // Garde la liste « objet pour chaque déclencheur » à jour (après un import, etc.)
  if (typeof renderTriggerObjects === 'function') renderTriggerObjects();
  updateObjectNameLabel();
}

// Nom de l'objet sélectionné, affiché dans « Objet sélectionné » (textContent : le nom
// vient d'un fichier importé ou d'une saisie, donc jamais sous confiance)
function updateObjectNameLabel() {
  const el = document.getElementById('object-name-val');
  if (el) el.textContent = state.selectedObject ? state.selectedObject.name : '—';
}

function renameSelectedObject() {
  if (!state.selectedObject) { alert("Sélectionne un objet d'abord !"); return; }
  const obj = state.objects.find(o => o.id === state.selectedObject.id) || state.selectedObject;
  const v = prompt('Nouveau nom de l\'objet :', obj.name);
  if (v === null) return;
  const name = v.trim().slice(0, 40);
  if (!name) return;
  obj.name = name;
  state.selectedObject.name = name;
  saveToStorage();
  renderObjects();
}

function deleteObject(id) {
  const obj = state.objects.find(o => o.id === id);
  if (!obj || !confirm('Supprimer « ' + obj.name + ' » ?')) return;
  state.objects = state.objects.filter(o => o.id !== id);
  if (state.selectedObject && state.selectedObject.id === id) state.selectedObject = state.objects[0] || null;
  saveToStorage();
  renderObjects();
}

function selectObject(obj) {
  const freshObj = state.objects.find(o => o.id === obj.id);
  state.selectedObject = freshObj || obj;
  renderObjects();
  saveToStorage();
}


function updateSize() {
  const val = document.getElementById('size-slider').value;
  document.getElementById('size-val').textContent = val + '%';
  saveToStorage();
}

function openSizePreview() {
  if (!state.selectedObject) { alert('Sélectionne un objet d\'abord !'); return; }
  const page = document.getElementById('size-preview-page');
  const img = document.getElementById('size-preview-img');
  img.src = state.selectedObject.src;
  setPreviewPercent(parseFloat(document.getElementById('size-slider').value) || 100, false);
  page.style.display = 'flex';
}

// ── RÉGLAGE DE LA TAILLE AU PINCH ZOOM ──
// On pince l'image avec deux doigts pour choisir sa taille (en % du « 100 % » de l'objet).
// « Valider » fait de la taille affichée le nouveau 100 % de l'objet (sa taille réelle) ;
// fermer la page garde simplement le pourcentage choisi.
function previewBaseWidth() {
  const o = state.objects.find(x => state.selectedObject && x.id === state.selectedObject.id);
  return ((o && o.realSize) || (state.selectedObject && state.selectedObject.realSize)) || 60;
}

function previewScaleFor(pct) {
  return (pct / 100 * previewBaseWidth() * SIZE_CALIBRATION) / 100;
}

// Affiche l'objet à pct % et met le curseur caché d'accord (c'est lui que le reste de l'appli lit)
function setPreviewPercent(pct, save) {
  pct = Math.min(Math.max(Math.round(pct), 10), 250);
  const img = document.getElementById('size-preview-img');
  img.style.width = '60vmin';
  img.style.transform = `scale(${previewScaleFor(pct)})`;
  img.style.transformOrigin = 'center center';
  document.getElementById('size-val-preview').textContent = pct + '%';
  document.getElementById('size-slider').value = pct;
  document.getElementById('size-val').textContent = pct + '%';
  if (save) saveToStorage();
  return pct;
}

// « Valider » : la taille affichée devient le 100 % de cet objet
function validateSize() {
  if (!state.selectedObject) return;
  const pct = parseFloat(document.getElementById('size-slider').value) || 100;
  const newReal = Math.max(1, Math.round(previewScaleFor(pct) * 100 / SIZE_CALIBRATION * 10) / 10);
  const obj = state.objects.find(o => o.id === state.selectedObject.id);
  if (obj) obj.realSize = newReal;
  state.selectedObject.realSize = newReal;
  setPreviewPercent(100, true);
}

function setupSizePinch() {
  const page = document.getElementById('size-preview-page');
  if (!page) return;
  let startDist = 0, startPct = 100;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  page.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      startDist = dist(e.touches);
      startPct = parseFloat(document.getElementById('size-slider').value) || 100;
    }
  }, { passive: true });
  page.addEventListener('touchmove', e => {
    if (e.touches.length === 2 && startDist > 0) {
      e.preventDefault();
      setPreviewPercent(startPct * dist(e.touches) / startDist, false);
    }
  }, { passive: false });
  page.addEventListener('touchend', e => {
    if (startDist > 0 && e.touches.length < 2) { startDist = 0; saveToStorage(); }
  }, { passive: true });
}

function closeSizePreview() {
  document.getElementById('size-preview-page').style.display = 'none';
}

function resetSize() {
  if (!state.selectedObject) return;
  setPreviewPercent(100, true);
}

setupSizePinch();

// ── VITESSE DE SORTIE (test) ──
function updateExitSpeed() {
  const val = document.getElementById('exit-speed-slider').value;
  document.getElementById('exit-speed-val').textContent = val + 'ms';
  saveToStorage();
}

function openExitSpeedPreview() {
  if (!state.selectedObject) { alert('Sélectionne un objet d\'abord !'); return; }
  const page = document.getElementById('exit-speed-preview-page');
  const img = document.getElementById('exit-speed-preview-img');
  const val = document.getElementById('exit-speed-slider').value;
  img.src = state.selectedObject.src;
  img.style.transition = 'none';
  img.style.transform = 'translate(-50%, -50%)';
  document.getElementById('exit-speed-slider-preview').value = val;
  document.getElementById('exit-speed-val-preview').textContent = val + 'ms';
  page.style.display = 'block';
}

function closeExitSpeedPreview() {
  document.getElementById('exit-speed-preview-page').style.display = 'none';
}

function updateExitSpeedFromPreview(val) {
  document.getElementById('exit-speed-val-preview').textContent = val + 'ms';
  document.getElementById('exit-speed-slider').value = val;
  document.getElementById('exit-speed-val').textContent = val + 'ms';
  saveToStorage();
}

function testExitAnimation() {
  const img = document.getElementById('exit-speed-preview-img');
  const speed = parseInt(document.getElementById('exit-speed-slider-preview').value);
  const dist = Math.max(window.innerWidth, window.innerHeight);
  img.style.transition = 'none';
  img.style.transform = 'translate(-50%, -50%)';
  // force reflow pour que la transition suivante reparte bien du centre
  void img.offsetWidth;
  img.style.transition = `transform ${speed}ms ease-in`;
  img.style.transform = `translate(calc(-50% + ${dist}px), -50%)`;
  setTimeout(() => {
    img.style.transition = 'none';
    img.style.transform = 'translate(-50%, -50%)';
  }, speed + 80);
}

function importObject() {
  document.getElementById('import-input').click();
}

// Image importée : on la relit dans un canvas, puis on la ré-encode proprement. Ça règle
// les images illisibles (format ou type de fichier mal reconnu : l'image est alors
// refusée AVANT d'être enregistrée, au lieu d'échouer plus tard) et réduit leur poids
// (le stockage du téléphone est limité à ~5 Mo pour toute l'appli).
// PNG / WebP / GIF gardent leur transparence (sortie PNG) ; le reste sort en JPEG.
const IMPORT_MAX_SIDE = 1200; // plus grand côté maximal, en pixels

function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      try {
        const nw = im.naturalWidth, nh = im.naturalHeight;
        if (!nw || !nh) throw new Error('empty');
        const scale = Math.min(1, IMPORT_MAX_SIDE / Math.max(nw, nh));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(nw * scale));
        c.height = Math.max(1, Math.round(nh * scale));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        const keepAlpha = /png|webp|gif/i.test(file.type) || /\.(png|webp|gif)$/i.test(file.name);
        resolve(keepAlpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9));
      } catch (e) {
        reject(e);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    im.src = url;
  });
}

async function handleImport(input) {
  const files = Array.from(input.files);
  input.value = '';
  if (!files.length) return;
  const failed = [];
  let last = null;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    try {
      const src = await readImageAsDataUrl(file);
      const obj = { id: Date.now() + i, name: file.name, src: src };
      state.objects.push(obj);
      if (!saveToStorage()) {
        // Stockage plein : on n'ajoute pas un objet qui serait perdu au prochain lancement
        state.objects.pop();
        alert("Le stockage du téléphone est plein : impossible d'ajouter « " + file.name + ' ». Supprime des objets ou des fonds d\'écran, puis réessaie.');
        break;
      }
      last = obj;
    } catch (e) {
      failed.push(file.name);
    }
  }
  if (last) selectObject(last); else renderObjects();
  if (failed.length) {
    alert("Image illisible, non importée : " + failed.join(', ') + '. Essaie de l\'exporter en PNG ou JPEG.');
  }
}
