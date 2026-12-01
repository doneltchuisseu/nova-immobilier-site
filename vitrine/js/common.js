/* Nova Immobilier — script commun à toutes les pages */
(function () {
  'use strict';

  const WA_ICON = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16 3C8.8 3 3 8.8 3 16c0 2.3.6 4.5 1.8 6.4L3 29l6.8-1.8c1.8 1 3.9 1.5 6.2 1.5 7.2 0 13-5.8 13-13S23.2 3 16 3zm0 23.7c-2 0-3.9-.5-5.6-1.5l-.4-.2-4 1.1 1.1-3.9-.3-.4C6.7 20.1 6.2 18.1 6.2 16 6.2 10.6 10.6 6.2 16 6.2S25.8 10.6 25.8 16 21.4 26.7 16 26.7zm5.7-7.9c-.3-.2-1.8-.9-2.1-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1c-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1s0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.6l-1-2.3c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.4c.2.2 2.4 3.7 5.9 5.2 2.9 1.2 3.5.9 4.1.9.6-.1 1.8-.7 2.1-1.4.3-.7.3-1.3.2-1.4-.1-.2-.3-.3-.6-.4z"/></svg>';

  const $ = (sel, root = document) => root.querySelector(sel);

  const esc = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fcfa = (n) => new Intl.NumberFormat('fr-FR').format(Number(n) || 0) + ' FCFA';
  const prixLabel = (t) => (t.prix_fcfa ? fcfa(t.prix_fcfa) : 'Prix sur demande');

  async function api(url, options = {}) {
    if (window.NovaStatic) return window.NovaStatic(url, options);
    const opts = { credentials: 'same-origin', headers: {}, ...options };
    opts.headers = { Accept: 'application/json', 'X-Requested-With': 'fetch', ...opts.headers };
    if (opts.body && !(opts.body instanceof FormData)) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch(url, opts);
    } catch {
      throw new Error('Connexion impossible. Vérifiez votre réseau et réessayez.');
    }
    let data = null;
    if (res.status !== 204) {
      try { data = await res.json(); } catch { data = null; }
    }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'Une erreur est survenue.');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  let configPromise = null;
  function getConfig() {
    if (!configPromise) {
      configPromise = api('/api/config').catch(() => ({}));
    }
    return configPromise;
  }

  function toast(message, type = 'ok') {
    let zone = $('#toastZone');
    if (!zone) {
      zone = document.createElement('div');
      zone.id = 'toastZone';
      zone.className = 'toast-zone';
      zone.setAttribute('role', 'status');
      zone.setAttribute('aria-live', 'polite');
      document.body.appendChild(zone);
    }
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' is-error' : '');
    el.textContent = message;
    zone.appendChild(el);
    setTimeout(() => el.remove(), 4800);
  }

  function setupHeader() {
    const header = $('.site-header');
    if (!header) return;
    const onScroll = () => header.classList.toggle('is-solid', window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    const toggle = $('.menu-toggle');
    const nav = $('#mainNav');
    if (toggle && nav) {
      toggle.addEventListener('click', () => {
        const open = nav.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', String(open));
      });
      nav.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => {
        nav.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }));
    }
  }

  function setupWhatsApp(cfg) {
    const base = cfg.whatsappUrl;
    const text = encodeURIComponent('Bonjour Nova Immobilier, je souhaite des informations sur vos terrains à Yaoundé.');
    const href = base ? `${base}?text=${text}` : '/contact.html';
    const a = document.createElement('a');
    a.className = 'wa-float';
    a.href = href;
    a.target = base ? '_blank' : '_self';
    a.rel = 'noopener';
    a.setAttribute('aria-label', 'Discuter avec Nova Immobilier sur WhatsApp');
    a.innerHTML = WA_ICON;
    document.body.appendChild(a);
  }

  function fillCompanyInfo(cfg) {
    document.querySelectorAll('[data-cfg]').forEach((el) => {
      const key = el.getAttribute('data-cfg');
      const value = cfg[key];
      el.textContent = value || 'À renseigner';
      if (!value) el.classList.add('muted');
    });
    document.querySelectorAll('[data-cfg-href]').forEach((el) => {
      const key = el.getAttribute('data-cfg-href');
      const map = { tel: cfg.telephone && `tel:${cfg.telephone.replace(/\s/g, '')}`, mail: cfg.email && `mailto:${cfg.email}`, wa: cfg.whatsappUrl };
      if (map[key]) el.setAttribute('href', map[key]);
    });
    document.querySelectorAll('[data-wa-link]').forEach((el) => {
      if (cfg.whatsappUrl) el.setAttribute('href', cfg.whatsappUrl);
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    setupHeader();
    document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
    const cfg = await getConfig();
    fillCompanyInfo(cfg);
    if (!document.body.classList.contains('admin-page')) setupWhatsApp(cfg);
    document.dispatchEvent(new CustomEvent('nova:ready', { detail: { config: cfg } }));
  });

  const LAND_ICON = '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 50h52M10 50l8-18 6 8 8-14 8 14 6-6 8 16"/><circle cx="48" cy="16" r="5"/></svg>';

  function statusLabel(t) {
    return { disponible: 'Disponible', reserve: 'Réservé', vendu: 'Vendu' }[t.statut] || t.statut_label || '';
  }

  // Carte de terrain : photo, statut, zone, chiffres clés, prix et bouton « Ça m'intéresse ».
  const ICON = {
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    area: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 4h16v16H4z"/><path d="M4 9h5M15 4v5M9 20v-5"/></svg>',
    deed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 3h9l5 5v13H5z"/><path d="M14 3v5h5M9 13l2 2 4-4"/></svg>',
    cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2"/><circle cx="12" cy="12.5" r="3.2"/><path d="M8 6l1.5-2h5L16 6"/></svg>'
  };
  function terrainCard(t) {
    const photos = t.photos || [];
    const cover = photos[0]
      ? `<img src="${esc(photos[0].url)}" alt="${esc(t.titre)}, ${esc(t.quartier)}" loading="lazy" decoding="async">`
      : `<div class="placeholder">${LAND_ICON}</div>`;
    const hasDeed = (t.caracteristiques || []).some((c) => /titre foncier/i.test(c));
    const label = `${t.titre}, ${t.quartier}`;
    return `
      <article class="card">
        <a class="card-media" href="/terrain.html?id=${encodeURIComponent(t.id)}" aria-label="Voir la fiche de ${esc(label)}">
          ${cover}
          <span class="badge badge--${esc(t.statut)}">${esc(statusLabel(t))}</span>
          <span class="photo-count">${ICON.cam} ${photos.length}</span>
        </a>
        <div class="card-body">
          <a class="card-title" href="/terrain.html?id=${encodeURIComponent(t.id)}">${esc(t.titre)}</a>
          <div class="card-loc">${ICON.pin}<span>${esc(t.quartier)}, ${esc(t.ville || 'Yaoundé')}</span></div>
          <ul class="card-facts">
            <li>${ICON.area}<span>${esc(new Intl.NumberFormat('fr-FR').format(t.superficie_m2))} m²</span></li>
            ${hasDeed ? `<li>${ICON.deed}<span>Titre foncier</span></li>` : ''}
          </ul>
          <div class="card-foot">
            <div class="card-price">${esc(prixLabel(t))}</div>
            <button class="btn btn--blue" type="button" data-interest="${esc(t.id)}" data-label="${esc(label)}">Ça m'intéresse</button>
          </div>
        </div>
      </article>`;
  }

  // Formulaire d'intérêt : s'ouvre au clic sur « Ça m'intéresse ».
  let interestDialog = null;
  function openInterest(id, label) {
    if (!interestDialog) {
      interestDialog = document.createElement('dialog');
      interestDialog.className = 'modal';
      interestDialog.setAttribute('aria-labelledby', 'interestTitle');
      document.body.appendChild(interestDialog);
      interestDialog.addEventListener('click', (e) => { if (e.target === interestDialog) interestDialog.close(); });
    }
    interestDialog.innerHTML = `
      <div class="modal-inner">
        <div class="modal-head">
          <h2 id="interestTitle">Ça vous intéresse ?</h2>
          <button class="icon-btn" type="button" aria-label="Fermer" data-close>×</button>
        </div>
        <p class="hint">${esc(label)} · Un conseiller Nova vous recontacte pour organiser la visite.</p>
        <form class="form" id="interestForm" novalidate>
          <input type="hidden" name="terrain_id" value="${esc(id)}">
          <div class="hp" aria-hidden="true"><label>Ne pas remplir <input name="website" tabindex="-1" autocomplete="off"></label></div>
          <div class="form-grid">
            <div class="field">
              <label for="iNom">Nom complet <span class="req" aria-hidden="true">*</span></label>
              <input id="iNom" name="nom" required maxlength="120" autocomplete="name">
              <span class="field-error" data-error-for="nom"></span>
            </div>
            <div class="field">
              <label for="iTel">Téléphone <span class="req" aria-hidden="true">*</span></label>
              <input id="iTel" name="telephone" type="tel" required maxlength="25" autocomplete="tel" placeholder="+237 6XX XXX XXX">
              <span class="field-error" data-error-for="telephone"></span>
            </div>
          </div>
          <div class="field">
            <label for="iEmail">Email (facultatif)</label>
            <input id="iEmail" name="email" type="email" maxlength="254" autocomplete="email">
            <span class="field-error" data-error-for="email"></span>
          </div>
          <div class="field">
            <label for="iMsg">Un message ? (facultatif)</label>
            <textarea id="iMsg" name="message" maxlength="500" rows="3" placeholder="Vos disponibilités, vos questions…"></textarea>
          </div>
          <div class="form-status" id="interestStatus" role="status"></div>
          <div class="btn-row">
            <button class="btn btn--blue" type="submit" id="interestBtn">Envoyer</button>
            <button class="btn btn--line" type="button" data-close>Annuler</button>
          </div>
        </form>
      </div>`;
    interestDialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => interestDialog.close()));
    const form = interestDialog.querySelector('#interestForm');
    const status = interestDialog.querySelector('#interestStatus');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      form.querySelectorAll('.field-error').forEach((el) => { el.textContent = ''; });
      form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
      const data = Object.fromEntries(new FormData(form).entries());
      if (!data.nom || data.nom.trim().length < 2) { const i = form.querySelector('[name="nom"]'); i.setAttribute('aria-invalid', 'true'); form.querySelector('[data-error-for="nom"]').textContent = 'Indiquez votre nom complet.'; i.focus(); return; }
      if (!data.telephone || data.telephone.trim().length < 6) { const i = form.querySelector('[name="telephone"]'); i.setAttribute('aria-invalid', 'true'); form.querySelector('[data-error-for="telephone"]').textContent = 'Indiquez un numéro de téléphone.'; i.focus(); return; }
      const btn = form.querySelector('#interestBtn');
      btn.disabled = true;
      try {
        const res = await api('/api/interets', { method: 'POST', body: { ...data, terrain_id: Number(data.terrain_id) } });
        form.innerHTML = `<div class="form-status is-ok">${esc(res.message)}</div><div class="btn-row"><button class="btn btn--line" type="button" data-close>Fermer</button></div>`;
        form.querySelector('[data-close]').addEventListener('click', () => interestDialog.close());
      } catch (err) {
        status.className = 'form-status is-error';
        status.textContent = err.message;
        btn.disabled = false;
      }
    });
    interestDialog.showModal();
    interestDialog.querySelector('#iNom').focus();
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-interest]');
    if (btn) openInterest(btn.dataset.interest, btn.dataset.label);
  });

  window.Nova = { api, esc, fcfa, prixLabel, toast, getConfig, WA_ICON, LAND_ICON, terrainCard, openInterest, statusLabel, $ };
})();
