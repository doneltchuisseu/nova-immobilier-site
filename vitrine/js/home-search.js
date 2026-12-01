/* Barre de recherche de l'accueil : remplit les secteurs depuis le catalogue. */
(function () {
  'use strict';
  const sel = document.getElementById('sQuartier');
  const data = window.NOVA_CATALOGUE;
  if (!sel || !data) return;
  data.quartiers.forEach((q) => sel.add(new Option(q, q)));
})();
