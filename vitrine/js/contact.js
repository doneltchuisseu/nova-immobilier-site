/* Formulaire de contact */
(function () {
  'use strict';
  const { api, toast } = window.Nova;
  const form = document.getElementById('contactForm');
  const status = document.getElementById('contactStatus');
  const btn = document.getElementById('contactBtn');

  function setError(field, msg) {
    const input = form.querySelector(`[name="${field}"]`);
    const err = form.querySelector(`[data-error-for="${field}"]`);
    if (input) input.setAttribute('aria-invalid', 'true');
    if (err) err.textContent = msg;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    status.className = 'form-status';
    status.textContent = '';
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    form.querySelectorAll('.field-error').forEach((el) => { el.textContent = ''; });

    const data = Object.fromEntries(new FormData(form).entries());
    const problems = [];
    if (!data.nom || data.nom.trim().length < 2) problems.push(['nom', 'Indiquez votre nom complet.']);
    if (!data.message || data.message.trim().length < 5) problems.push(['message', 'Écrivez un message d\'au moins quelques mots.']);
    if (!data.email && !data.telephone) {
      problems.push(['email', 'Indiquez un email ou un téléphone pour vous répondre.']);
    }
    if (problems.length) {
      problems.forEach(([f, m]) => setError(f, m));
      form.querySelector(`[name="${problems[0][0]}"]`).focus();
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Envoi en cours…';
    try {
      const res = await api('/api/contact', { method: 'POST', body: data });
      status.className = 'form-status is-ok';
      status.textContent = res.message;
      form.reset();
      toast('Message envoyé. Merci !');
    } catch (err) {
      status.className = 'form-status is-error';
      status.textContent = err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Envoyer le message';
    }
  });
})();
