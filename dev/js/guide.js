// ── GUIDE D'UTILISATION ──
// Petit rectangle au centre de l'écran (le reste de la page est flouté derrière), avec
// plusieurs pages : flèches en bas pour naviguer, « Passer le guide » entre les deux.
// Pour changer le texte, modifie GUIDE_PAGES : { title, text: [paragraphes] }.
// Tout est affiché avec textContent (jamais en HTML).
const GUIDE_PAGES = [
  {
    title: 'Bienvenue dans MagicPhone',
    text: [
      "MagicPhone fait apparaître une carte, une pièce ou n'importe quel objet « de derrière » ton téléphone, par-dessus un faux fond d'écran.",
      "Ce guide résume comment préparer un tour. Tu peux le rouvrir à tout moment avec le bouton ⓘ."
    ]
  },
  {
    title: '1. Tes objets',
    text: [
      "Touche le « + » dans « Objet à faire apparaître » pour importer des images (cartes, pièces...). Utilise de préférence des images détourées (PNG fond transparent).",
      "Touche un objet pour le sélectionner ; « Renommer » (dans « Objet sélectionné ») change son nom, visible dans les routines. Dans « Taille », touche « Régler », pince l'image avec deux doigts pour choisir sa taille, puis « Valider » pour en faire le 100 % de l'objet."
    ]
  },
  {
    title: '2. Le faux fond d\'écran',
    text: [
      "Dans « Fonds d'écran », choisis jusqu'à 3 captures d'écran de ton vrai écran d'accueil. Pendant le tour, balaie l'écran vers la gauche ou la droite pour changer de page (sans boucle : la dernière page ne revient pas à la première).",
      "Dans la même section, choisis ton modèle de téléphone, ajuste le bandeau noir du haut pour masquer la barre de l'heure et de la batterieavec « Réglage fin », et cale le fond sur ton vrai écran avec « Zoom et position du fond » (pince et glisse)."
    ]
  },
  {
    title: '3. Les déclencheurs',
    text: [
      "Un déclencheur, c'est ce qui fait apparaître l'objet : secouer le téléphone (Shake), ou toucher un coin ou le centre de l'écran.",
      "Tu peux en activer plusieurs en même temps. Le shake et le parallaxe ont besoin de l'autorisation des capteurs : l'appli la demande au lancement. Si tu refuses, le tour continue sans eux (un toucher au centre remplace le shake s'il était seul)."
    ]
  },
  {
    title: '4. Pendant le tour',
    text: [
      "Quand l'objet apparaît, incline le téléphone : il glisse comme une bille et rebondit sur les bords (parallaxe).",
      "Pour le faire disparaître, fais-le sortir de l'écran avec le doigt. Pour quitter le tour, balaie avec 3 doigts vers le bas."
    ]
  },
  {
    title: '5. Les routines',
    text: [
      "Une routine enregistre un tour complet : une suite d'étapes (objet, nombre de répétitions, déclencheurs) et tous les réglages.",
      "Touche « + Nouvelle routine », ajoute des étapes, règle les options, puis « Lancer la routine ». Chaque routine a ses propres réglages. C'est aussi là que tu choisis un objet différent pour chaque déclencheur."
    ]
  },
  {
    title: '6. Prêt et verrouillage',
    text: [
      "La page « Prêt » te demande de tenir le téléphone dans la position du tour : cette inclinaison sert de zéro au mouvement des objets.",
      "Le verrouillage empêche tout déclencheur tant que tu n'as pas touché la zone choisie. Ce toucher ne fait pas apparaître l'objet : seuls les suivants le font."
    ]
  },
  {
    title: '7. Hors ligne',
    text: [
      "Touche « Préparer » dans « Mode hors ligne » quand tu as du réseau : l'appli se copie sur le téléphone et marche ensuite sans connexion.",
      "Bon spectacle !"
    ]
  }
];

let guideIndex = 0;

function openGuide() {
  const overlay = document.getElementById('guide-overlay');
  if (!overlay) return;
  guideIndex = 0;
  renderGuide();
  overlay.style.display = 'flex';
}

function closeGuide() {
  const overlay = document.getElementById('guide-overlay');
  if (overlay) overlay.style.display = 'none';
}

function guideGo(delta) {
  const n = guideIndex + delta;
  if (n < 0 || n >= GUIDE_PAGES.length) return;
  guideIndex = n;
  renderGuide();
}

function renderGuide() {
  const page = GUIDE_PAGES[guideIndex];
  const title = document.getElementById('guide-title');
  const body = document.getElementById('guide-body');
  const count = document.getElementById('guide-count');
  const prev = document.getElementById('guide-prev');
  const next = document.getElementById('guide-next');
  if (!page || !title || !body) return;
  title.textContent = page.title;
  body.innerHTML = '';
  page.text.forEach(t => {
    const p = document.createElement('p');
    p.textContent = t;
    body.appendChild(p);
  });
  body.scrollTop = 0;
  if (count) count.textContent = (guideIndex + 1) + ' / ' + GUIDE_PAGES.length;
  if (prev) prev.style.opacity = guideIndex === 0 ? '0.25' : '1';
  if (next) next.style.opacity = guideIndex === GUIDE_PAGES.length - 1 ? '0.25' : '1';
}

// Toucher en dehors du rectangle (sur la partie floutée) ferme aussi le guide
window.addEventListener('load', () => {
  const overlay = document.getElementById('guide-overlay');
  if (overlay) overlay.addEventListener('click', e => { if (e.target === overlay) closeGuide(); });
});
