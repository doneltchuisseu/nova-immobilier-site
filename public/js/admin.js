/* Espace administrateur Nova Immobilier */
(function () {
  'use strict';
  const { api, esc, toast, prixLabel, LAND_ICON, statusLabel, $ } = window.Nova;
  const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const MAX_BYTES = 5 * 1024 * 1024;

  const state = { terrains: [], visites: [], messages: [], interets: [], editingId: null, photos: [] };

  // ---------- Affichage des vues ----------
  function showLogin() {
    $('#dashView').hidden = true;
    $('#loginView').hidden = false;
    document.title = 'Connexion | Espace administrateur Nova Immobilier';
    $('#loginEmail').focus();
  }
  function showDash() {
    $('#loginView').hidden = true;
    $('#dashView').hidden = false;
    document.title = 'Administration | Nova Immobilier';
  }

  // Toute erreur 401 ramène à l'écran de connexion.
  async function call(url, opts) {
    try {
      return await api(url, opts);
    } catch (err) {
      if (err.status === 401) {
        showLogin();
        toast('Votre session a expiré. Reconnectez-vous.', 'error');
      }
      throw err;
    }
  }

  // ---------- Connexion / déconnexion ----------
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = $('#loginError');
    errorEl.textContent = '';
    const email = $('#loginEmail').value.trim();
    const password = $('#loginPass').value;
    if (!email || !password) {
      errorEl.textContent = 'Renseignez votre email et votre mot de passe.';
      return;
    }
    const btn = $('#loginBtn');
    btn.disabled = true;
    try {
      await api('/api/admin/login', { method: 'POST', body: { email, password } });
      $('#loginPass').value = '';
      showDash();
      await loadAll();
    } catch (err) {
      errorEl.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  $('#logoutBtn').addEventListener('click', async () => {
    try { await api('/api/admin/logout', { method: 'POST' }); } catch { /* session déjà close */ }
    state.terrains = []; state.visites = []; state.messages = [];
    showLogin();
  });

  // ---------- Onglets ----------
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => selectTab(tab.dataset.tab));
  });
  function selectTab(name) {
    document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('is-active', p.id === `panel-${name}`));
  }

  function setPill(id, n) {
    const el = $(id);
    el.textContent = n;
    el.hidden = !n;
  }

  // ---------- Terrains ----------
  function terrainRow(t) {
    const thumb = t.photos && t.photos[0]
      ? `<img class="thumb-mini" src="${esc(t.photos[0].url)}" alt="" loading="lazy">`
      : `<span class="thumb-mini thumb-mini--empty">${LAND_ICON}</span>`;
    const statusTag = { disponible: 'tag--ok', reserve: 'tag--warn', vendu: 'tag--muted' }[t.statut] || '';
    return `
      <tr data-id="${t.id}">
        <td>${thumb}</td>
        <td><b>${esc(t.titre)}</b><div class="muted">${t.reference ? 'Réf. ' + esc(t.reference) : 'Sans référence'} · ${t.photos.length} photo${t.photos.length > 1 ? 's' : ''}</div></td>
        <td>${esc(t.quartier)}</td>
        <td>${esc(new Intl.NumberFormat('fr-FR').format(t.superficie_m2))} m²</td>
        <td>${esc(t.prix_fcfa ? new Intl.NumberFormat('fr-FR').format(t.prix_fcfa) : 'Sur demande')}</td>
        <td><span class="tag ${statusTag}">${esc(statusLabel(t))}</span></td>
        <td>${t.publie ? '<span class="tag tag--ok">Oui</span>' : '<span class="tag tag--muted">Brouillon</span>'}</td>
        <td>
          <div class="actions">
            <button class="btn btn--line btn--sm" type="button" data-action="edit">Modifier</button>
            <button class="btn btn--danger btn--sm" type="button" data-action="delete">Supprimer</button>
          </div>
        </td>
      </tr>`;
  }

  function renderTerrains() {
    const rows = $('#terrainRows');
    rows.innerHTML = state.terrains.length
      ? state.terrains.map(terrainRow).join('')
      : '<tr class="empty-row"><td colspan="8">Aucun terrain pour le moment. Ajoutez votre premier terrain avec le bouton ci-dessus.</td></tr>';
    $('#count-terrains').textContent = state.terrains.length;
  }

  $('#terrainRows').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const id = Number(btn.closest('tr').dataset.id);
    const t = state.terrains.find((x) => x.id === id);
    if (!t) return;
    if (btn.dataset.action === 'edit') openModal(t);
    if (btn.dataset.action === 'delete') removeTerrain(t);
  });

  async function removeTerrain(t) {
    const ok = window.confirm(`Supprimer définitivement « ${t.titre} » et toutes ses photos ? Cette action est irréversible.`);
    if (!ok) return;
    try {
      await call(`/api/admin/terrains/${t.id}`, { method: 'DELETE' });
      state.terrains = state.terrains.filter((x) => x.id !== t.id);
      renderTerrains();
      toast('Terrain supprimé.');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ---------- Fiche terrain (modal) ----------
  const modal = $('#terrainModal');
  const form = $('#terrainForm');

  function openModal(t = null) {
    state.editingId = t ? t.id : null;
    state.photos = t ? t.photos.slice() : [];
    form.reset();
    form.querySelectorAll('.field-error').forEach((el) => { el.textContent = ''; });
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    $('#modalStatus').className = 'form-status';
    $('#modalStatus').textContent = '';
    $('#modalTitle').textContent = t ? `Modifier : ${t.titre}` : 'Nouveau terrain';
    if (t) {
      form.titre.value = t.titre;
      form.reference.value = t.reference || '';
      form.quartier.value = t.quartier;
      form.superficie_m2.value = t.superficie_m2;
      form.prix_fcfa.value = t.prix_fcfa ?? '';
      form.statut.value = t.statut;
      form.description.value = t.description || '';
      form.caracteristiques.value = (t.caracteristiques || []).join('\n');
      $('#fPublie').checked = !!t.publie;
    } else {
      $('#fPublie').checked = true;
      form.statut.value = 'disponible';
    }
    renderPhotos();
    $('#photoBlock').hidden = !state.editingId;
    modal.showModal();
    form.titre.focus();
  }

  function closeModal() { modal.close(); }
  modal.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

  function renderPhotos() {
    const grid = $('#photoGrid');
    grid.innerHTML = state.photos.length
      ? state.photos.map((p) => `
          <div class="photo-item" data-photo="${p.id}">
            <img src="${esc(p.url)}" alt="Photo du terrain" loading="lazy">
            <button type="button" aria-label="Supprimer cette photo">×</button>
          </div>`).join('')
      : '<p class="hint">Aucune photo pour le moment.</p>';
  }

  $('#photoGrid').addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const id = Number(btn.closest('.photo-item').dataset.photo);
    if (!window.confirm('Supprimer cette photo ?')) return;
    try {
      await call(`/api/admin/photos/${id}`, { method: 'DELETE' });
      state.photos = state.photos.filter((p) => p.id !== id);
      renderPhotos();
      await refreshTerrain(state.editingId);
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  function readForm() {
    const fd = new FormData(form);
    return {
      titre: fd.get('titre'),
      reference: fd.get('reference'),
      quartier: fd.get('quartier'),
      superficie_m2: fd.get('superficie_m2'),
      prix_fcfa: fd.get('prix_fcfa'),
      statut: fd.get('statut'),
      description: fd.get('description'),
      caracteristiques: fd.get('caracteristiques'),
      publie: $('#fPublie').checked,
    };
  }

  function validateForm(d) {
    const errors = {};
    if (!d.titre || !d.titre.trim()) errors.titre = 'Le titre est obligatoire.';
    if (!d.quartier || !d.quartier.trim()) errors.quartier = 'Le quartier est obligatoire.';
    if (!/^\s*\d[\d\s]*$/.test(String(d.superficie_m2 || ''))) errors.superficie_m2 = 'Indiquez une superficie en m² (nombre entier).';
    if (String(d.prix_fcfa || '').trim() && !/^\s*\d[\d\s]*$/.test(String(d.prix_fcfa))) errors.prix_fcfa = 'Indiquez un prix en FCFA (nombre entier).';
    return errors;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = readForm();
    const errors = validateForm(data);
    form.querySelectorAll('.field-error').forEach((el) => { el.textContent = ''; });
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    const keys = Object.keys(errors);
    if (keys.length) {
      keys.forEach((k) => {
        form[k].setAttribute('aria-invalid', 'true');
        form.querySelector(`[data-error-for="${k}"]`).textContent = errors[k];
      });
      form[keys[0]].focus();
      return;
    }

    const status = $('#modalStatus');
    const btn = $('#saveBtn');
    btn.disabled = true;
    status.className = 'form-status';
    status.textContent = '';
    try {
      const url = state.editingId ? `/api/admin/terrains/${state.editingId}` : '/api/admin/terrains';
      const saved = await call(url, { method: state.editingId ? 'PUT' : 'POST', body: data });
      upsertTerrain(saved);
      renderTerrains();
      if (!state.editingId) {
        // Après création, on reste dans la fiche pour ajouter les photos.
        state.editingId = saved.id;
        state.photos = saved.photos;
        $('#modalTitle').textContent = `Modifier : ${saved.titre}`;
        $('#photoBlock').hidden = false;
        renderPhotos();
      }
      status.className = 'form-status is-ok';
      status.textContent = 'Terrain enregistré.';
      toast('Annonce enregistrée.');
    } catch (err) {
      status.className = 'form-status is-error';
      status.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  $('#newTerrain').addEventListener('click', () => openModal(null));

  function upsertTerrain(t) {
    const i = state.terrains.findIndex((x) => x.id === t.id);
    if (i === -1) state.terrains.unshift(t);
    else state.terrains[i] = t;
  }

  async function refreshTerrain(id) {
    if (!id) return;
    const t = state.terrains.find((x) => x.id === id);
    const data = await call('/api/admin/terrains');
    state.terrains = data.items;
    const fresh = state.terrains.find((x) => x.id === id) || t;
    if (fresh) state.photos = fresh.photos.slice();
    renderTerrains();
  }

  // Téléversement des photos
  $('#uploadBtn').addEventListener('click', async () => {
    const input = $('#fPhotos');
    const files = Array.from(input.files || []);
    const status = $('#modalStatus');
    if (!state.editingId) {
      status.className = 'form-status is-error';
      status.textContent = 'Enregistrez d\'abord le terrain, puis ajoutez les photos.';
      return;
    }
    if (!files.length) {
      status.className = 'form-status is-error';
      status.textContent = 'Choisissez au moins une photo.';
      return;
    }
    const bad = files.find((f) => !ALLOWED_TYPES.includes(f.type) || f.size > MAX_BYTES);
    if (bad) {
      status.className = 'form-status is-error';
      status.textContent = `« ${bad.name} » n'est pas accepté : JPG, PNG ou WebP, 5 Mo maximum.`;
      return;
    }
    const fd = new FormData();
    files.forEach((f) => fd.append('photos', f));
    const btn = $('#uploadBtn');
    btn.disabled = true;
    btn.textContent = 'Envoi…';
    try {
      const saved = await call(`/api/admin/terrains/${state.editingId}/photos`, { method: 'POST', body: fd });
      upsertTerrain(saved);
      state.photos = saved.photos;
      renderPhotos();
      renderTerrains();
      input.value = '';
      status.className = 'form-status is-ok';
      status.textContent = 'Photos ajoutées.';
    } catch (err) {
      status.className = 'form-status is-error';
      status.textContent = err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Téléverser';
    }
  });

  // ---------- Demandes de visite ----------
  function renderVisites() {
    const rows = $('#visitRows');
    const news = state.visites.filter((v) => v.statut === 'nouvelle').length;
    setPill('#count-visites', news);
    rows.innerHTML = state.visites.length
      ? state.visites.map((v) => `
          <tr data-id="${v.id}" class="${v.statut === 'nouvelle' ? 'unread' : ''}">
            <td>${esc(formatDate(v.created_at))}</td>
            <td><b>${esc(v.nom)}</b><div class="muted">${esc(v.telephone)}${v.email ? ' · ' + esc(v.email) : ''}</div></td>
            <td>${esc(v.terrain_titre || 'Terrain supprimé')}</td>
            <td>${v.date_souhaitee ? esc(v.date_souhaitee) : '—'}</td>
            <td><div class="msg-body">${esc(v.message || '—')}</div></td>
            <td><span class="tag ${v.statut === 'nouvelle' ? 'tag--new' : 'tag--ok'}">${v.statut === 'nouvelle' ? 'Nouvelle' : 'Traitée'}</span></td>
            <td><button class="btn btn--line btn--sm" type="button" data-action="toggle-visit">${v.statut === 'nouvelle' ? 'Marquer traitée' : 'Rouvrir'}</button></td>
          </tr>`).join('')
      : '<tr class="empty-row"><td colspan="7">Aucune demande de visite pour le moment.</td></tr>';
  }

  $('#visitRows').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action="toggle-visit"]');
    if (!btn) return;
    const id = Number(btn.closest('tr').dataset.id);
    const v = state.visites.find((x) => x.id === id);
    if (!v) return;
    const next = v.statut === 'nouvelle' ? 'traitee' : 'nouvelle';
    try {
      await call(`/api/admin/visites/${id}`, { method: 'PATCH', body: { statut: next } });
      v.statut = next;
      renderVisites();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // ---------- Messages ----------
  function renderMessages() {
    const rows = $('#messageRows');
    const unread = state.messages.filter((m) => !m.lu).length;
    setPill('#count-messages', unread);
    rows.innerHTML = state.messages.length
      ? state.messages.map((m) => `
          <tr data-id="${m.id}" class="${m.lu ? '' : 'unread'}">
            <td>${esc(formatDate(m.created_at))}</td>
            <td><b>${esc(m.nom)}</b><div class="muted">${[m.telephone, m.email].filter(Boolean).map(esc).join(' · ') || '—'}</div></td>
            <td>${esc(m.sujet || '—')}</td>
            <td><div class="msg-body">${esc(m.message)}</div></td>
            <td><span class="tag ${m.lu ? 'tag--muted' : 'tag--new'}">${m.lu ? 'Lu' : 'Non lu'}</span></td>
            <td><button class="btn btn--line btn--sm" type="button" data-action="toggle-read">${m.lu ? 'Marquer non lu' : 'Marquer lu'}</button></td>
          </tr>`).join('')
      : '<tr class="empty-row"><td colspan="6">Aucun message pour le moment.</td></tr>';
  }

  $('#messageRows').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action="toggle-read"]');
    if (!btn) return;
    const id = Number(btn.closest('tr').dataset.id);
    const m = state.messages.find((x) => x.id === id);
    if (!m) return;
    try {
      await call(`/api/admin/messages/${id}`, { method: 'PATCH', body: { lu: !m.lu } });
      m.lu = m.lu ? 0 : 1;
      renderMessages();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // ---------- Intérêts des clients ----------
  function renderInterets() {
    const rows = $('#interetRows');
    const news = state.interets.filter((i) => i.statut === 'nouveau').length;
    setPill('#count-interets', news);
    rows.innerHTML = state.interets.length
      ? state.interets.map((i) => `
          <tr data-id="${i.id}" class="${i.statut === 'nouveau' ? 'unread' : ''}">
            <td>${esc(formatDate(i.created_at))}</td>
            <td><b>${esc(i.nom)}</b><div class="muted">${esc(i.telephone)}${i.email ? ' · ' + esc(i.email) : ''}</div></td>
            <td>${esc(i.terrain_titre || 'Terrain retiré')}${i.terrain_quartier ? '<div class="muted">' + esc(i.terrain_quartier) + '</div>' : ''}</td>
            <td><div class="msg-body">${esc(i.message || '—')}</div></td>
            <td><span class="tag ${i.statut === 'nouveau' ? 'tag--new' : 'tag--ok'}">${i.statut === 'nouveau' ? 'Nouveau' : 'Traité'}</span></td>
            <td><button class="btn btn--line btn--sm" type="button" data-action="toggle-interet">${i.statut === 'nouveau' ? 'Marquer traité' : 'Rouvrir'}</button></td>
          </tr>`).join('')
      : '<tr class="empty-row"><td colspan="6">Aucun intérêt enregistré pour le moment.</td></tr>';
  }

  $('#interetRows').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action="toggle-interet"]');
    if (!btn) return;
    const id = Number(btn.closest('tr').dataset.id);
    const i = state.interets.find((x) => x.id === id);
    if (!i) return;
    const next = i.statut === 'nouveau' ? 'traite' : 'nouveau';
    try {
      await call(`/api/admin/interets/${id}`, { method: 'PATCH', body: { statut: next } });
      i.statut = next;
      renderInterets();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  function formatDate(value) {
    if (!value) return '—';
    const d = new Date(String(value).replace(' ', 'T') + 'Z');
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  }

  // ---------- Chargement ----------
  async function loadAll() {
    const [t, v, m] = await Promise.all([
      call('/api/admin/terrains'),
      call('/api/admin/visites'),
      call('/api/admin/messages'),
    ]);
    state.terrains = t.items;
    state.visites = v.items;
    state.messages = m.items;
    renderTerrains();
    renderVisites();
    renderMessages();
    const it = await call('/api/admin/interets');
    state.interets = it.items;
    renderInterets();
  }

  // Connexion existante ?
  (async () => {
    try {
      await api('/api/admin/me');
      showDash();
      await loadAll();
    } catch {
      showLogin();
    }
  })();
})();
