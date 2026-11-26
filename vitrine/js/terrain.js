/* Fiche terrain : affichage, galerie et demande de visite */
(function () {
  'use strict';
  const { api, esc, fcfa, prixLabel, toast, LAND_ICON, statusLabel, $ } = window.Nova;

  const id = Number(new URLSearchParams(location.search).get('id'));
  const fiche = $('#fiche');
  const visite = $('#visite');

  function notFound() {
    document.title = 'Terrain introuvable | Nova Immobilier';
    fiche.innerHTML = `
      <div class="empty-state empty-state--full">
        <h3>Ce terrain n'est plus disponible</h3>
        <p>Il a peut-être été vendu ou retiré du catalogue. Découvrez nos autres terrains.</p>
        <a class="btn btn--navy" href="/terrains.html">Voir le catalogue</a>
      </div>`;
  }

  function render(t) {
    const m2 = new Intl.NumberFormat('fr-FR').format(t.superficie_m2);
    const photos = t.photos || [];
    const main = photos.length
      ? `<img id="mainImg" src="${esc(photos[0].url)}" alt="${esc(t.titre)}, ${esc(t.quartier)}">`
      : `<div class="placeholder">${LAND_ICON}</div>`;
    const thumbs = photos.length > 1
      ? `<div class="thumbs" role="group" aria-label="Photos du terrain">${photos.map((p, i) =>
          `<button type="button" data-src="${esc(p.url)}" aria-current="${i === 0}" aria-label="Photo ${i + 1}">
             <img src="${esc(p.url)}" alt="" loading="lazy">
           </button>`).join('')}</div>`
      : '';
    const features = (t.caracteristiques || []).length
      ? `<ul class="features-list">${t.caracteristiques.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`
      : '<p class="muted">Caractéristiques communiquées sur demande.</p>';
    const canVisit = t.statut !== 'vendu';

    document.title = `${t.titre} à ${t.quartier}, Yaoundé | Nova Immobilier`;
    setMeta('description', `${t.titre} à ${t.quartier}, Yaoundé : ${m2} m², ${prixLabel(t)}. Demandez une visite avec Nova Immobilier.`);
    setMeta('og:title', `${t.titre} à ${t.quartier} | Nova Immobilier`, 'property');
    setMeta('og:description', `${m2} m² à ${t.quartier}, Yaoundé, ${prixLabel(t)}.`, 'property');
    if (photos[0]) setMeta('og:image', location.origin + photos[0].url, 'property');
    setCanonical(`/terrain.html?id=${t.id}`);
    setJsonLd(t, m2);
    $('#crumb').textContent = t.titre;

    fiche.innerHTML = `
      <div class="detail">
        <div>
          <div class="gallery-main">${main}<span class="badge badge--${esc(t.statut)}">${esc(statusLabel(t))}</span></div>
          ${thumbs}
        </div>
        <aside class="spec-card" aria-label="Informations clés">
          <span class="eyebrow">${esc(t.quartier)}, ${esc(t.ville)}</span>
          <h1 class="h1-detail">${esc(t.titre)}</h1>
          <div class="price">${esc(prixLabel(t))}</div>
          <ul class="specs">
            <li><span>Superficie</span><b>${esc(m2)} m²</b></li>
            <li><span>Quartier</span><b>${esc(t.quartier)}</b></li>
            <li><span>Ville</span><b>${esc(t.ville)}</b></li>
            <li><span>Disponibilité</span><b>${esc(statusLabel(t))}</b></li>
            ${t.reference ? `<li><span>Référence</span><b>${esc(t.reference)}</b></li>` : ''}
          </ul>
          ${canVisit
            ? '<a class="btn btn--gold btn--block" href="#visite" id="openVisit">Demander une visite</a>'
            : '<p class="muted">Ce terrain n\'est plus à la vente.</p>'}
        </aside>
      </div>

      <div class="detail-sub">
        <div>
          <h2 class="h2-small">Description</h2>
          <p class="description">${esc(t.description || 'Description bientôt disponible.')}</p>
        </div>
        <div>
          <h2 class="h2-small">Caractéristiques</h2>
          ${features}
        </div>
      </div>`;

    if (canVisit) {
      visite.hidden = false;
      $('#terrainId').value = String(t.id);
    }

    const gallery = document.querySelector('.thumbs');
    if (gallery) {
      gallery.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-src]');
        if (!btn) return;
        $('#mainImg').src = btn.dataset.src;
        gallery.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b === btn)));
      });
    }
  }

  function setMeta(name, content, attr = 'name') {
    let el = document.querySelector(`meta[${attr}="${name}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, name);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  }

  function setCanonical(path) {
    let link = document.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    link.href = path;
  }

  function setJsonLd(t, m2) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Offer',
      name: `${t.titre} à ${t.quartier}, Yaoundé`,
      description: t.description || undefined,
      price: t.prix_fcfa,
      priceCurrency: 'XAF',
      availability: t.statut === 'disponible' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
      itemOffered: {
        '@type': 'Accommodation',
        name: t.titre,
        floorSize: { '@type': 'QuantitativeValue', value: t.superficie_m2, unitCode: 'MTK' },
        address: { '@type': 'PostalAddress', addressLocality: t.ville, addressRegion: t.quartier, addressCountry: 'CM' },
        image: t.photos && t.photos[0] ? location.origin + t.photos[0].url : undefined,
      },
      seller: { '@type': 'RealEstateAgent', name: 'Nova Immobilier' },
    });
    script.id = 'ld-terrain';
    document.getElementById('ld-terrain')?.remove();
    document.head.appendChild(script);
  }

  // ---------- Formulaire de demande de visite ----------
  function setupVisitForm() {
    const form = $('#visiteForm');
    const status = $('#visiteStatus');
    const btn = $('#visiteBtn');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      status.className = 'form-status';
      status.textContent = '';
      form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
      form.querySelectorAll('.field-error').forEach((el) => { el.textContent = ''; });

      const data = Object.fromEntries(new FormData(form).entries());
      const missing = [];
      if (!data.nom || data.nom.trim().length < 2) missing.push(['nom', 'Indiquez votre nom complet.']);
      if (!data.telephone || data.telephone.trim().length < 6) missing.push(['telephone', 'Indiquez un numéro de téléphone valide.']);
      if (missing.length) {
        missing.forEach(([field, msg]) => showFieldError(form, field, msg));
        missing[0] && form.querySelector(`[name="${missing[0][0]}"]`).focus();
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Envoi en cours…';
      try {
        const res = await api('/api/visites', {
          method: 'POST',
          body: {
            terrain_id: Number(data.terrain_id),
            nom: data.nom,
            telephone: data.telephone,
            email: data.email,
            date_souhaitee: data.date_souhaitee,
            message: data.message,
            website: data.website,
          },
        });
        status.className = 'form-status is-ok';
        status.textContent = res.message;
        form.reset();
        $('#terrainId').value = String(id);
        toast('Demande de visite envoyée.');
      } catch (err) {
        status.className = 'form-status is-error';
        status.textContent = err.message;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Envoyer ma demande de visite';
      }
    });
  }

  function showFieldError(form, field, msg) {
    const input = form.querySelector(`[name="${field}"]`);
    const err = form.querySelector(`[data-error-for="${field}"]`);
    if (input) input.setAttribute('aria-invalid', 'true');
    if (err) err.textContent = msg;
  }

  setupVisitForm();

  if (!Number.isSafeInteger(id) || id <= 0) {
    notFound();
    return;
  }
  api(`/api/terrains/${id}`)
    .then(render)
    .catch((err) => {
      if (err.status === 404) return notFound();
      fiche.innerHTML = `<div class="empty-state empty-state--full"><p>${esc(err.message)}</p></div>`;
    });
})();
