'use strict';

// Importe le catalogue Nova Immobilier (seed/catalogue.json) dans la base.
// Idempotent : un terrain déjà présent (même référence) est ignoré.
// Usage : npm run seed
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../config');
const { openDb } = require('../db');

const SEED_DIR = path.join(config.ROOT, 'seed');
const catalogue = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'catalogue.json'), 'utf8'));

const db = openDb(config.DB_FILE);
fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });

const exists = db.prepare('SELECT id FROM terrains WHERE reference = ?');
const insertTerrain = db.prepare(`
  INSERT INTO terrains (reference, titre, quartier, ville, superficie_m2, prix_fcfa, statut, description, caracteristiques, publie)
  VALUES (?, ?, ?, 'Yaoundé', ?, NULL, 'disponible', ?, ?, 1)`);
const insertPhoto = db.prepare('INSERT INTO terrain_photos (terrain_id, fichier, ordre) VALUES (?, ?, 0)');

let added = 0;
let skipped = 0;
for (const item of catalogue) {
  if (exists.get(item.reference)) { skipped++; continue; }
  const info = insertTerrain.run(
    item.reference, item.titre, item.quartier, item.superficie_m2, item.description,
    JSON.stringify(item.caracteristiques || [])
  );
  const ext = path.extname(item.photo).toLowerCase() || '.jpg';
  const name = crypto.randomBytes(16).toString('hex') + ext;
  fs.copyFileSync(path.join(SEED_DIR, 'photos', item.photo), path.join(config.UPLOAD_DIR, name));
  insertPhoto.run(Number(info.lastInsertRowid), name);
  added++;
}
db.close();
console.log(`Catalogue importé : ${added} terrain(s) ajouté(s), ${skipped} déjà présent(s).`);
