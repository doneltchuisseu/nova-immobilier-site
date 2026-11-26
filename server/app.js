'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const multer = require('multer');

const V = require('./validate');
const { openDb } = require('./db');
const { createAuth, hashPassword, verifyPassword, DUMMY_HASH } = require('./auth');

const STATUTS = ['disponible', 'reserve', 'vendu'];
const STATUT_LABELS = { disponible: 'Disponible', reserve: 'Réservé', vendu: 'Vendu' };
const STATIC_PAGES = ['/', '/a-propos', '/terrains', '/services', '/contact'];

const PHOTO_SIGNATURES = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
};
const EXT_BY_MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

function createApp(config = {}) {
  const cfg = { ...require('./config'), ...config };
  const db = openDb(cfg.DB_FILE);
  const auth = createAuth({ db, config: cfg });

  fs.mkdirSync(cfg.UPLOAD_DIR, { recursive: true });

  const app = express();
  app.disable('x-powered-by');
  if (cfg.TRUST_PROXY) app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'"],
        'frame-src': ["'self'", 'https://www.openstreetmap.org'],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'", 'https://wa.me'],
        'frame-ancestors': ["'none'"],
        'upgrade-insecure-requests': cfg.IS_PROD ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: cfg.IS_PROD,
  }));
  app.use(compression());
  app.use(express.json({ limit: '100kb', strict: true }));

  const publicLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Trop de demandes. Réessayez dans quelques minutes.' },
  });
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { error: 'Trop de tentatives de connexion. Réessayez plus tard.' },
  });

  // ---------- Fichiers statiques ----------
  app.use(express.static(cfg.PUBLIC_DIR, {
    index: 'index.html',
    extensions: ['html'],
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }
    },
  }));

  // Photos téléversées : servies depuis UPLOAD_DIR (disque persistant sur Render).
  app.use('/uploads', express.static(cfg.UPLOAD_DIR, { maxAge: '7d', index: false }));

  // ---------- Helpers ----------
  function photosFor(terrainIds) {
    if (!terrainIds.length) return new Map();
    const placeholders = terrainIds.map(() => '?').join(',');
    const rows = db.prepare(
      `SELECT id, terrain_id, fichier FROM terrain_photos WHERE terrain_id IN (${placeholders}) ORDER BY ordre, id`
    ).all(...terrainIds);
    const map = new Map();
    for (const r of rows) {
      if (!map.has(r.terrain_id)) map.set(r.terrain_id, []);
      map.get(r.terrain_id).push({ id: r.id, url: `/uploads/${r.fichier}` });
    }
    return map;
  }

  function serializeTerrains(rows) {
    const photos = photosFor(rows.map((r) => r.id));
    return rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      titre: r.titre,
      quartier: r.quartier,
      ville: r.ville,
      superficie_m2: r.superficie_m2,
      prix_fcfa: r.prix_fcfa,
      statut: r.statut,
      statut_label: STATUT_LABELS[r.statut],
      description: r.description,
      caracteristiques: JSON.parse(r.caracteristiques || '[]'),
      publie: !!r.publie,
      photos: photos.get(r.id) || [],
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  }

  function parseTerrainInput(b) {
    if (!b || typeof b !== 'object') throw new V.ValidationError('Données invalides.');
    let caracteristiques = b.caracteristiques ?? [];
    if (typeof caracteristiques === 'string') caracteristiques = caracteristiques.split('\n');
    if (!Array.isArray(caracteristiques)) throw new V.ValidationError('Les caractéristiques sont invalides.');
    caracteristiques = caracteristiques.map((c) => String(c).trim()).filter(Boolean);
    if (caracteristiques.length > 20 || caracteristiques.some((c) => c.length > 120)) {
      throw new V.ValidationError('Maximum 20 caractéristiques de 120 caractères chacune.');
    }
    return {
      reference: V.text(b.reference, 'La référence', { max: 40 }),
      titre: V.text(b.titre, 'Le titre', { max: 120, required: true }),
      quartier: V.text(b.quartier, 'Le quartier', { max: 80, required: true }),
      superficie_m2: V.integer(b.superficie_m2, 'La superficie', { min: 1, max: 10_000_000, required: true }),
      prix_fcfa: V.integer(b.prix_fcfa, 'Le prix', { min: 0, max: 1_000_000_000_000 }),
      statut: V.oneOf(b.statut || 'disponible', STATUTS, 'Le statut'),
      description: V.text(b.description, 'La description', { max: 5000 }) || '',
      caracteristiques: JSON.stringify(caracteristiques),
      publie: b.publie === false || b.publie === 'false' || b.publie === 0 ? 0 : 1,
    };
  }

  function getTerrainRow(id) {
    return db.prepare('SELECT * FROM terrains WHERE id = ?').get(id);
  }

  // Ignore les robots : un champ caché "website" doit rester vide.
  const isBot = (body) => typeof body?.website === 'string' && body.website.trim() !== '';

  app.get('/favicon.ico', (req, res) => res.redirect(301, '/img/favicon.svg'));

  // ---------- Configuration publique ----------
  app.get('/api/config', (req, res) => {
    res.set('Cache-Control', 'public, max-age=300');
    res.json({
      ...cfg.COMPANY,
      whatsappUrl: cfg.COMPANY.whatsapp ? `https://wa.me/${cfg.COMPANY.whatsapp}` : null,
    });
  });

  // ---------- Terrains (public) ----------
  app.get('/api/terrains', (req, res) => {
    const where = ['publie = 1'];
    const params = [];
    if (STATUTS.includes(req.query.statut)) {
      where.push('statut = ?');
      params.push(req.query.statut);
    }
    if (typeof req.query.quartier === 'string' && req.query.quartier.trim()) {
      where.push('quartier = ?');
      params.push(req.query.quartier.trim().slice(0, 80));
    }
    const rows = db.prepare(
      `SELECT * FROM terrains WHERE ${where.join(' AND ')}
       ORDER BY id ASC`
    ).all(...params);
    const quartiers = db.prepare(
      'SELECT DISTINCT quartier FROM terrains WHERE publie = 1 ORDER BY quartier'
    ).all().map((r) => r.quartier);
    res.set('Cache-Control', 'no-cache');
    res.json({ items: serializeTerrains(rows), quartiers });
  });

  app.get('/api/terrains/:id', (req, res) => {
    const id = Number(req.params.id);
    const row = Number.isSafeInteger(id) ? db.prepare('SELECT * FROM terrains WHERE id = ? AND publie = 1').get(id) : null;
    if (!row) return res.status(404).json({ error: 'Terrain introuvable.' });
    res.json(serializeTerrains([row])[0]);
  });

  // ---------- Demandes de visite et contact ----------
  app.post('/api/visites', publicLimiter, (req, res, next) => {
    try {
      const b = req.body || {};
      if (isBot(b)) return res.status(201).json({ ok: true });
      const terrainId = b.terrain_id === undefined || b.terrain_id === null || b.terrain_id === ''
        ? null : V.integer(b.terrain_id, 'Le terrain', { min: 1, required: true });
      if (terrainId !== null && !db.prepare('SELECT 1 FROM terrains WHERE id = ? AND publie = 1').get(terrainId)) {
        throw new V.ValidationError('Ce terrain n\'est plus disponible à la visite.');
      }
      const data = {
        nom: V.text(b.nom, 'Le nom', { max: 120, required: true }),
        telephone: V.phone(b.telephone, 'Le téléphone', { required: true }),
        email: V.email(b.email, 'L\'email'),
        date_souhaitee: V.date(b.date_souhaitee, 'La date souhaitée'),
        message: V.text(b.message, 'Le message', { max: 1000 }),
      };
      db.prepare(`INSERT INTO demandes_visite (terrain_id, nom, telephone, email, date_souhaitee, message)
                  VALUES (?, ?, ?, ?, ?, ?)`)
        .run(terrainId, data.nom, data.telephone, data.email, data.date_souhaitee, data.message);
      res.status(201).json({ ok: true, message: 'Votre demande de visite a bien été enregistrée. Nous vous contactons rapidement.' });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/contact', publicLimiter, (req, res, next) => {
    try {
      const b = req.body || {};
      if (isBot(b)) return res.status(201).json({ ok: true });
      const data = {
        nom: V.text(b.nom, 'Le nom', { max: 120, required: true }),
        email: V.email(b.email, 'L\'email'),
        telephone: V.phone(b.telephone, 'Le téléphone'),
        sujet: V.text(b.sujet, 'Le sujet', { max: 150 }),
        message: V.text(b.message, 'Le message', { max: 3000, required: true }),
      };
      if (!data.email && !data.telephone) {
        throw new V.ValidationError('Indiquez au moins un email ou un numéro de téléphone pour vous répondre.');
      }
      db.prepare(`INSERT INTO messages (nom, email, telephone, sujet, message) VALUES (?, ?, ?, ?, ?)`)
        .run(data.nom, data.email, data.telephone, data.sujet, data.message);
      res.status(201).json({ ok: true, message: 'Merci, votre message a bien été envoyé.' });
    } catch (err) {
      next(err);
    }
  });

  // ---------- Intérêt d'un client pour un terrain ----------
  app.post('/api/interets', publicLimiter, (req, res, next) => {
    try {
      const b = req.body || {};
      if (isBot(b)) return res.status(201).json({ ok: true });
      const terrainId = V.integer(b.terrain_id, 'Le terrain', { min: 1, required: true });
      if (!db.prepare('SELECT 1 FROM terrains WHERE id = ? AND publie = 1').get(terrainId)) {
        throw new V.ValidationError('Ce terrain n\'est plus disponible.');
      }
      const data = {
        nom: V.text(b.nom, 'Le nom', { max: 120, required: true }),
        telephone: V.phone(b.telephone, 'Le téléphone', { required: true }),
        email: V.email(b.email, 'L\'email'),
        message: V.text(b.message, 'Le message', { max: 500 }),
      };
      db.prepare('INSERT INTO interets (terrain_id, nom, telephone, email, message) VALUES (?, ?, ?, ?, ?)')
        .run(terrainId, data.nom, data.telephone, data.email, data.message);
      res.status(201).json({ ok: true, message: 'Merci ! Un conseiller Nova vous contacte rapidement pour ce terrain.' });
    } catch (err) {
      next(err);
    }
  });

  // ---------- Plan du site ----------
  app.get('/sitemap.xml', (req, res) => {
    const ids = db.prepare('SELECT id, updated_at FROM terrains WHERE publie = 1 ORDER BY id').all();
    const urls = [
      ...STATIC_PAGES.map((p) => `<url><loc>${cfg.SITE_URL}${p}</loc></url>`),
      ...ids.map((t) => `<url><loc>${cfg.SITE_URL}/terrain?id=${t.id}</loc><lastmod>${String(t.updated_at).slice(0, 10)}</lastmod></url>`),
    ];
    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
    );
  });

  // ---------- Administration : authentification ----------
  const admin = express.Router();
  admin.use(auth.requireFetchHeader);

  admin.post('/login', loginLimiter, (req, res, next) => {
    try {
      const email = V.email(req.body?.email, 'L\'email', { required: true });
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!password) throw new V.ValidationError('Le mot de passe est obligatoire.');
      const row = db.prepare('SELECT id, password_hash FROM admins WHERE email = ?').get(email);
      const ok = row ? verifyPassword(password, row.password_hash) : (verifyPassword(password, DUMMY_HASH) && false);
      if (!ok) return res.status(401).json({ error: 'Email ou mot de passe incorrect.' });
      auth.startSession(res, row.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  admin.post('/logout', (req, res) => {
    auth.endSession(req, res);
    res.json({ ok: true });
  });

  admin.get('/me', auth.requireAdmin, (req, res) => {
    const row = db.prepare('SELECT email FROM admins WHERE id = ?').get(req.adminId);
    res.json({ email: row?.email || null });
  });

  // Toutes les routes ci-dessous exigent une session valide.
  admin.use(auth.requireAdmin);

  // ---------- Administration : terrains ----------
  admin.get('/terrains', (req, res) => {
    const rows = db.prepare('SELECT * FROM terrains ORDER BY created_at DESC, id DESC').all();
    res.json({ items: serializeTerrains(rows) });
  });

  admin.post('/terrains', (req, res, next) => {
    try {
      const d = parseTerrainInput(req.body);
      const info = db.prepare(`
        INSERT INTO terrains (reference, titre, quartier, superficie_m2, prix_fcfa, statut, description, caracteristiques, publie)
        VALUES (@reference, @titre, @quartier, @superficie_m2, @prix_fcfa, @statut, @description, @caracteristiques, @publie)
      `).run(d);
      res.status(201).json(serializeTerrains([getTerrainRow(Number(info.lastInsertRowid))])[0]);
    } catch (err) {
      next(err);
    }
  });

  admin.put('/terrains/:id', (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!getTerrainRow(id)) return res.status(404).json({ error: 'Terrain introuvable.' });
      const d = parseTerrainInput(req.body);
      db.prepare(`
        UPDATE terrains SET reference=@reference, titre=@titre, quartier=@quartier, superficie_m2=@superficie_m2,
          prix_fcfa=@prix_fcfa, statut=@statut, description=@description, caracteristiques=@caracteristiques,
          publie=@publie, updated_at=datetime('now')
        WHERE id = @id
      `).run({ ...d, id });
      res.json(serializeTerrains([getTerrainRow(id)])[0]);
    } catch (err) {
      next(err);
    }
  });

  function removeFiles(names) {
    for (const name of names) {
      const file = path.join(cfg.UPLOAD_DIR, path.basename(name));
      fs.promises.unlink(file).catch(() => {});
    }
  }

  admin.delete('/terrains/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!getTerrainRow(id)) return res.status(404).json({ error: 'Terrain introuvable.' });
    const files = db.prepare('SELECT fichier FROM terrain_photos WHERE terrain_id = ?').all(id).map((r) => r.fichier);
    db.prepare('DELETE FROM terrains WHERE id = ?').run(id);
    removeFiles(files);
    res.status(204).end();
  });

  // ---------- Administration : photos ----------
  const upload = multer({
    storage: multer.diskStorage({
      destination: cfg.UPLOAD_DIR,
      filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + (EXT_BY_MIME[file.mimetype] || '')),
    }),
    limits: { fileSize: cfg.MAX_PHOTO_BYTES, files: cfg.MAX_PHOTOS_PER_UPLOAD },
    fileFilter: (req, file, cb) => {
      if (!PHOTO_SIGNATURES[file.mimetype]) {
        return cb(new V.ValidationError('Formats acceptés : JPG, PNG ou WebP.'));
      }
      cb(null, true);
    },
  });

  admin.post('/terrains/:id/photos', (req, res, next) => {
    const id = Number(req.params.id);
    if (!getTerrainRow(id)) return res.status(404).json({ error: 'Terrain introuvable.' });
    upload.array('photos', cfg.MAX_PHOTOS_PER_UPLOAD)(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: `Chaque photo doit faire moins de ${Math.round(cfg.MAX_PHOTO_BYTES / 1048576)} Mo.` });
        }
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return res.status(400).json({ error: `Maximum ${cfg.MAX_PHOTOS_PER_UPLOAD} photos par envoi.` });
        }
        return next(err);
      }
      const files = req.files || [];
      try {
        const valid = [];
        for (const f of files) {
          const head = Buffer.alloc(12);
          const fd = fs.openSync(f.path, 'r');
          fs.readSync(fd, head, 0, 12, 0);
          fs.closeSync(fd);
          if (!PHOTO_SIGNATURES[f.mimetype](head)) {
            fs.unlinkSync(f.path);
            throw new V.ValidationError('Un fichier ne correspond pas à une image valide.');
          }
          valid.push(f);
        }
        const maxOrdre = db.prepare('SELECT COALESCE(MAX(ordre), -1) AS m FROM terrain_photos WHERE terrain_id = ?').get(id).m;
        const insert = db.prepare('INSERT INTO terrain_photos (terrain_id, fichier, ordre) VALUES (?, ?, ?)');
        valid.forEach((f, i) => insert.run(id, f.filename, maxOrdre + 1 + i));
        res.status(201).json(serializeTerrains([getTerrainRow(id)])[0]);
      } catch (e) {
        for (const f of files) fs.promises.unlink(f.path).catch(() => {});
        next(e);
      }
    });
  });

  admin.delete('/photos/:id', (req, res) => {
    const row = db.prepare('SELECT fichier FROM terrain_photos WHERE id = ?').get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Photo introuvable.' });
    db.prepare('DELETE FROM terrain_photos WHERE id = ?').run(Number(req.params.id));
    removeFiles([row.fichier]);
    res.status(204).end();
  });

  // ---------- Administration : intérêts ----------
  admin.get('/interets', (req, res) => {
    const rows = db.prepare(`
      SELECT i.*, t.titre AS terrain_titre, t.quartier AS terrain_quartier FROM interets i
      LEFT JOIN terrains t ON t.id = i.terrain_id
      ORDER BY i.statut = 'nouveau' DESC, i.created_at DESC LIMIT 300`).all();
    res.json({ items: rows });
  });

  admin.patch('/interets/:id', (req, res, next) => {
    try {
      const statut = V.oneOf(req.body?.statut, ['nouveau', 'traite'], 'Le statut');
      const info = db.prepare('UPDATE interets SET statut = ? WHERE id = ?').run(statut, Number(req.params.id));
      if (!info.changes) return res.status(404).json({ error: 'Intérêt introuvable.' });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------- Administration : demandes et messages ----------
  admin.get('/visites', (req, res) => {
    const rows = db.prepare(`
      SELECT v.*, t.titre AS terrain_titre FROM demandes_visite v
      LEFT JOIN terrains t ON t.id = v.terrain_id
      ORDER BY v.statut = 'nouvelle' DESC, v.created_at DESC LIMIT 200`).all();
    res.json({ items: rows });
  });

  admin.patch('/visites/:id', (req, res, next) => {
    try {
      const statut = V.oneOf(req.body?.statut, ['nouvelle', 'traitee'], 'Le statut');
      const info = db.prepare('UPDATE demandes_visite SET statut = ? WHERE id = ?').run(statut, Number(req.params.id));
      if (!info.changes) return res.status(404).json({ error: 'Demande introuvable.' });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  admin.get('/messages', (req, res) => {
    res.json({ items: db.prepare('SELECT * FROM messages ORDER BY lu ASC, created_at DESC LIMIT 200').all() });
  });

  admin.patch('/messages/:id', (req, res, next) => {
    try {
      const lu = req.body?.lu === false ? 0 : 1;
      const info = db.prepare('UPDATE messages SET lu = ? WHERE id = ?').run(lu, Number(req.params.id));
      if (!info.changes) return res.status(404).json({ error: 'Message introuvable.' });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/admin', admin);

  // ---------- Gestion des erreurs ----------
  app.use('/api', (req, res) => res.status(404).json({ error: 'Ressource introuvable.' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof V.ValidationError) {
      return res.status(400).json({ error: err.message });
    }
    if (err.type === 'entity.parse.failed' || err.type === 'charset.unsupported' || err.status === 415) {
      return res.status(400).json({ error: 'Requête invalide.' });
    }
    console.error('[erreur]', err);
    res.status(500).json({ error: 'Une erreur est survenue. Réessayez plus tard.' });
  });

  app.locals.db = db;
  return app;
}

module.exports = { createApp };
