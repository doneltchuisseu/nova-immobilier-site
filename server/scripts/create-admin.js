'use strict';

// Usage : npm run create-admin -- email@exemple.com "mot de passe (12 caractères min.)"
const config = require('../config');
const { openDb } = require('../db');
const { hashPassword } = require('../auth');
const V = require('../validate');

(async () => {
  const [, , rawEmail, password] = process.argv;
  try {
    const email = V.email(rawEmail, 'L\'email', { required: true });
    if (!password || password.length < 12) throw new Error('Le mot de passe doit contenir au moins 12 caractères.');
    const db = openDb(config.DB_FILE);
    const existing = db.prepare('SELECT id FROM admins WHERE email = ?').get(email);
    if (existing) {
      db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hashPassword(password), existing.id);
      console.log(`Mot de passe mis à jour pour ${email}.`);
    } else {
      db.prepare('INSERT INTO admins (email, password_hash) VALUES (?, ?)').run(email, hashPassword(password));
      console.log(`Compte administrateur créé pour ${email}.`);
    }
    db.close();
  } catch (err) {
    console.error(`Erreur : ${err.message}`);
    process.exit(1);
  }
})();
