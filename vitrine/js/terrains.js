/* Catalogue des terrains : filtres et affichage */
(function () {
  'use strict';
  const { api, terrainCard, esc } = window.Nova;
  const $ = (s) => document.querySelector(s);
  const grid = $('#grid');
  const count = $('#count');
  let all = [];

  // Filtres reçus depuis la barre de recherche de l'accueil
  const params = new URLSearchParams(location.search);
  const surface = params.get('surface') || '';
  const inSurface = (m2) => !surface || (surface === 's' && m2 < 5000) || (surface === 'm' && m2 >= 5000 && m2 <= 15000) || (surface === 'l' && m2 > 15000);

  function render() {
    const q = $('#q').value.trim().toLowerCase();
    const quartier = $('#quartier').value;
    const statut = $('#statut').value;
    const list = all.filter((t) =>
      inSurface(t.superficie_m2) &&
      (!quartier || t.quartier === quartier) &&
      (!statut || t.statut === statut) &&
      (!q || `${t.titre} ${t.quartier} ${t.reference || ''}`.toLowerCase().includes(q))
    );
    count.textContent = list.length
      ? `${list.length} terrain${list.length > 1 ? 's' : ''} affiché${list.length > 1 ? 's' : ''}`
      : '';
    grid.innerHTML = list.length
      ? list.map(terrainCard).join('')
      : all.length
        ? `<div class="empty-state empty-state--full"><h3>Aucun terrain ne correspond à ces critères</h3><p>Modifiez vos filtres ou <a href="/contact">contactez-nous</a> pour une recherche personnalisée.</p></div>`
        : `<div class="empty-state empty-state--full">
             <h3>Nos prochaines parcelles seront publiées ici</h3>
             <p>Laissez-nous vos coordonnées pour être informé dès la mise en vente de nouveaux terrains à Yaoundé.</p>
             <a class="btn btn--navy" href="/contact">Être informé</a>
           </div>`;
  }

  async function load() {
    try {
      const data = await api('/api/terrains');
      all = data.items.slice();
      const select = $('#quartier');
      data.quartiers.forEach((q) => {
        const opt = new Option(q, q);
        select.add(opt);
      });
      if (params.get('quartier')) select.value = params.get('quartier');
      if (params.get('statut')) $('#statut').value = params.get('statut');
      render();
    } catch (e) {
      grid.innerHTML = `<div class="empty-state empty-state--full"><p>${esc(e.message)}</p></div>`;
    }
  }

  ['#q', '#quartier', '#statut'].forEach((sel) => $(sel).addEventListener('input', render));
  $('#filters').addEventListener('reset', () => setTimeout(render, 0));
  load();
})();
