'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../app');
const { hashPassword } = require('../auth');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-test-'));
const app = createApp({
  DB_FILE: path.join(tmp, 'test.db'),
  UPLOAD_DIR: path.join(tmp, 'uploads'),
  NODE_ENV: 'test',
  IS_PROD: false,
});
const db = app.locals.db;
let server;
let base;
let cookie = '';

const ADMIN_EMAIL = 'admin@nova.test';
const ADMIN_PASS = 'mot-de-passe-long-123';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 0)]);

function req(method, url, { body, headers = {}, raw, auth = true } = {}) {
  const h = { ...headers };
  if (auth && cookie) h.cookie = cookie;
  let payload;
  if (raw !== undefined) payload = raw;
  else if (body !== undefined) {
    h['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return fetch(base + url, { method, headers: h, body: payload, redirect: 'manual' });
}

// Requête d'écriture admin : inclut l'en-tête attendu par l'interface.
const admin = (method, url, body) => req(method, url, { body, headers: { 'X-Requested-With': 'fetch' } });

before(async () => {
  db.prepare('INSERT INTO admins (email, password_hash) VALUES (?, ?)').run(ADMIN_EMAIL, hashPassword(ADMIN_PASS));
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(() => {
  server.close();
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('le catalogue est vide au départ (aucune fausse annonce)', async () => {
  const res = await req('GET', '/api/terrains', { auth: false });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data.items, []);
  assert.deepEqual(data.quartiers, []);
});

test('les routes admin refusent les visiteurs non connectés', async () => {
  const res = await req('GET', '/api/admin/terrains', { auth: false });
  assert.equal(res.status, 401);
});

test('connexion refusée avec un mauvais mot de passe', async () => {
  const res = await req('POST', '/api/admin/login', {
    body: { email: ADMIN_EMAIL, password: 'mauvais-mot-de-passe' }, headers: { 'X-Requested-With': 'fetch' }, auth: false,
  });
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('set-cookie'), null);
});

test('connexion réussie : cookie HttpOnly et SameSite=Strict', async () => {
  const res = await req('POST', '/api/admin/login', {
    body: { email: ADMIN_EMAIL, password: ADMIN_PASS }, headers: { 'X-Requested-With': 'fetch' }, auth: false,
  });
  assert.equal(res.status, 200);
  const setCookie = res.headers.get('set-cookie');
  assert.match(setCookie, /nova_sid=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  cookie = setCookie.split(';')[0];
  const me = await req('GET', '/api/admin/me');
  assert.equal(me.status, 200);
  assert.equal((await me.json()).email, ADMIN_EMAIL);
});

test('une écriture sans en-tête X-Requested-With est refusée (protection CSRF)', async () => {
  const res = await req('POST', '/api/admin/terrains', {
    body: { titre: 'X', quartier: 'Y', superficie_m2: 100, prix_fcfa: 1000 },
  });
  assert.equal(res.status, 403);
});

let terrainId;
test('création d\'un terrain valide', async () => {
  const res = await admin('POST', '/api/admin/terrains', {
    titre: 'Parcelle Bastos 500 m²',
    reference: 'NI-001',
    quartier: 'Bastos',
    superficie_m2: 500,
    prix_fcfa: 25000000,
    statut: 'disponible',
    description: 'Terrain plat, accès route bitumée.',
    caracteristiques: ['Titre foncier', 'Eau et électricité'],
    publie: true,
  });
  assert.equal(res.status, 201);
  const t = await res.json();
  terrainId = t.id;
  assert.equal(t.prix_fcfa, 25000000);
  assert.deepEqual(t.caracteristiques, ['Titre foncier', 'Eau et électricité']);
});

test('le terrain publié apparaît dans le catalogue public', async () => {
  const data = await (await req('GET', '/api/terrains', { auth: false })).json();
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].titre, 'Parcelle Bastos 500 m²');
  assert.deepEqual(data.quartiers, ['Bastos']);
});

test('validation : prix décimal et superficie négative refusés', async () => {
  let res = await admin('POST', '/api/admin/terrains', { titre: 'A', quartier: 'B', superficie_m2: 100, prix_fcfa: '12.5' });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /Le prix/);
  res = await admin('POST', '/api/admin/terrains', { titre: 'A', quartier: 'B', superficie_m2: -5, prix_fcfa: 100 });
  assert.equal(res.status, 400);
});

test('validation : statut inconnu refusé', async () => {
  const res = await admin('POST', '/api/admin/terrains', {
    titre: 'A', quartier: 'B', superficie_m2: 100, prix_fcfa: 100, statut: 'n-importe-quoi',
  });
  assert.equal(res.status, 400);
});

test('un terrain non publié est invisible du public', async () => {
  const created = await (await admin('POST', '/api/admin/terrains', {
    titre: 'Brouillon', quartier: 'Odza', superficie_m2: 300, prix_fcfa: 9000000, publie: false,
  })).json();
  const pub = await req('GET', `/api/terrains/${created.id}`, { auth: false });
  assert.equal(pub.status, 404);
  const list = await (await req('GET', '/api/terrains', { auth: false })).json();
  assert.ok(!list.items.some((t) => t.id === created.id));
  await req('DELETE', `/api/admin/terrains/${created.id}`, { headers: { 'X-Requested-With': 'fetch' } });
});

test('modification d\'un terrain', async () => {
  const res = await admin('PUT', `/api/admin/terrains/${terrainId}`, {
    titre: 'Parcelle Bastos 500 m²', quartier: 'Bastos', superficie_m2: 520, prix_fcfa: 26000000,
    statut: 'reserve', publie: true, caracteristiques: 'Titre foncier\nRoute bitumée',
  });
  assert.equal(res.status, 200);
  const t = await res.json();
  assert.equal(t.superficie_m2, 520);
  assert.equal(t.statut, 'reserve');
  assert.deepEqual(t.caracteristiques, ['Titre foncier', 'Route bitumée']);
});

test('téléversement : une vraie image PNG est acceptée', async () => {
  const form = new FormData();
  form.append('photos', new Blob([PNG], { type: 'image/png' }), 'terrain.png');
  const res = await req('POST', `/api/admin/terrains/${terrainId}/photos`, {
    raw: form, headers: { 'X-Requested-With': 'fetch' },
  });
  assert.equal(res.status, 201);
  const t = await res.json();
  assert.equal(t.photos.length, 1);
  assert.match(t.photos[0].url, /^\/uploads\/[a-f0-9]{32}\.png$/);
  assert.ok(fs.existsSync(path.join(tmp, 'uploads', path.basename(t.photos[0].url))));
});

test('téléversement : un faux PNG (contenu texte) est rejeté et supprimé', async () => {
  const before = fs.readdirSync(path.join(tmp, 'uploads')).length;
  const form = new FormData();
  form.append('photos', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'faux.png');
  const res = await req('POST', `/api/admin/terrains/${terrainId}/photos`, {
    raw: form, headers: { 'X-Requested-With': 'fetch' },
  });
  assert.equal(res.status, 400);
  assert.equal(fs.readdirSync(path.join(tmp, 'uploads')).length, before);
});

test('téléversement : type de fichier non autorisé refusé', async () => {
  const form = new FormData();
  form.append('photos', new Blob(['ceci est un pdf'], { type: 'application/pdf' }), 'doc.pdf');
  const res = await req('POST', `/api/admin/terrains/${terrainId}/photos`, {
    raw: form, headers: { 'X-Requested-With': 'fetch' },
  });
  assert.equal(res.status, 400);
});

test('demande de visite : enregistrée pour un terrain publié', async () => {
  const res = await req('POST', '/api/visites', {
    auth: false,
    body: { terrain_id: terrainId, nom: 'Marie Ndongo', telephone: '+237 677 00 11 22', date_souhaitee: '2026-12-05', message: 'Samedi matin ?' },
  });
  assert.equal(res.status, 201);
  const visites = await (await req('GET', '/api/admin/visites')).json();
  assert.equal(visites.items.length, 1);
  assert.equal(visites.items[0].nom, 'Marie Ndongo');
  assert.equal(visites.items[0].statut, 'nouvelle');
});

test('demande de visite : champ piège rempli → faux succès, rien d\'enregistré', async () => {
  const before = (await (await req('GET', '/api/admin/visites')).json()).items.length;
  const res = await req('POST', '/api/visites', {
    auth: false, body: { terrain_id: terrainId, nom: 'Robot', telephone: '600000000', website: 'http://spam' },
  });
  assert.equal(res.status, 201);
  const after = (await (await req('GET', '/api/admin/visites')).json()).items.length;
  assert.equal(after, before);
});

test('demande de visite : refusée pour un terrain inexistant ou non publié', async () => {
  const res = await req('POST', '/api/visites', {
    auth: false, body: { terrain_id: 99999, nom: 'Test', telephone: '600112233' },
  });
  assert.equal(res.status, 400);
});

test('demande de visite : téléphone invalide refusé', async () => {
  const res = await req('POST', '/api/visites', {
    auth: false, body: { terrain_id: terrainId, nom: 'Test', telephone: 'abc' },
  });
  assert.equal(res.status, 400);
});

test('formulaire de contact : exige un email ou un téléphone', async () => {
  let res = await req('POST', '/api/contact', { auth: false, body: { nom: 'Paul', message: 'Bonjour, prix ?' } });
  assert.equal(res.status, 400);
  res = await req('POST', '/api/contact', { auth: false, body: { nom: 'Paul', email: 'paul@exemple.cm', message: 'Bonjour, prix ?' } });
  assert.equal(res.status, 201);
  const msgs = await (await req('GET', '/api/admin/messages')).json();
  assert.equal(msgs.items.length, 1);
  assert.equal(msgs.items[0].lu, 0);
});

test('la sortie ferme la session', async () => {
  const res = await req('POST', '/api/admin/logout', { headers: { 'X-Requested-With': 'fetch' } });
  assert.equal(res.status, 200);
  const after = await req('GET', '/api/admin/terrains');
  assert.equal(after.status, 401);
});

test('suppression : le terrain et ses photos disparaissent', async () => {
  // Reconnexion pour supprimer
  const login = await req('POST', '/api/admin/login', {
    body: { email: ADMIN_EMAIL, password: ADMIN_PASS }, headers: { 'X-Requested-With': 'fetch' }, auth: false,
  });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const res = await req('DELETE', `/api/admin/terrains/${terrainId}`, { headers: { 'X-Requested-With': 'fetch' } });
  assert.equal(res.status, 204);
  const left = fs.readdirSync(path.join(tmp, 'uploads'));
  assert.equal(left.length, 0);
  const pub = await req('GET', `/api/terrains/${terrainId}`, { auth: false });
  assert.equal(pub.status, 404);
});

test('les en-têtes de sécurité sont présents', async () => {
  const res = await req('GET', '/', { auth: false });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('le sitemap liste les pages publiques', async () => {
  const xml = await (await req('GET', '/sitemap.xml', { auth: false })).text();
  assert.match(xml, /<loc>http:\/\/localhost:3000\/terrains<\/loc>/);
});

test('intérêt client : enregistré, visible côté admin, champ piège ignoré', async () => {
  const t = await (await admin('POST', '/api/admin/terrains', {
    titre: 'Terrain intérêt', quartier: 'Mfou', superficie_m2: 900, publie: true,
  })).json();
  const ok = await req('POST', '/api/interets', { auth: false, body: { terrain_id: t.id, nom: 'Jean Mbarga', telephone: '+237 681 656 221', message: 'Visite samedi ?' } });
  assert.equal(ok.status, 201);
  const bot = await req('POST', '/api/interets', { auth: false, body: { terrain_id: t.id, nom: 'Robot', telephone: '600000000', website: 'spam' } });
  assert.equal(bot.status, 201);
  const bad = await req('POST', '/api/interets', { auth: false, body: { terrain_id: t.id, nom: 'X', telephone: 'abc' } });
  assert.equal(bad.status, 400);
  const list = await (await req('GET', '/api/admin/interets')).json();
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].nom, 'Jean Mbarga');
  assert.equal(list.items[0].statut, 'nouveau');
  const upd = await admin('PATCH', `/api/admin/interets/${list.items[0].id}`, { statut: 'traite' });
  assert.equal(upd.status, 200);
  await req('DELETE', `/api/admin/terrains/${t.id}`, { headers: { 'X-Requested-With': 'fetch' } });
});
