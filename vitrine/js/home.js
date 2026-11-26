/* Accueil : dernières disponibilités */
(function () {
  'use strict';
  const { api, terrainCard, esc } = window.Nova;
  const target = document.getElementById('featured');
  if (!target) return;

  api('/api/terrains')
    .then(({ items }) => {
      const dispo = items.filter((t) => t.statut === 'disponible');
      const list = dispo.length ? dispo : items;
      if (!list.length) {
        target.innerHTML = `
          <div class="empty-state empty-state--full">
            <h3>Nos prochaines disponibilités seront publiées ici</h3>
            <p>Laissez-nous votre contact : nous vous informerons dès l'ouverture de nouveaux terrains à Yaoundé.</p>
            <a class="btn btn--navy" href="/contact">Être informé</a>
          </div>`;
        return;
      }
      target.innerHTML = list.map(terrainCard).join('');
    })
    .catch(() => {
      target.innerHTML = `<div class="empty-state empty-state--full"><p>Les disponibilités ne peuvent pas être chargées pour le moment. <a href="/terrains">Consultez notre catalogue</a>.</p></div>`;
    });
})();
