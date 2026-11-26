'use strict';

const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const env = process.env;

module.exports = {
  ROOT,
  NODE_ENV: env.NODE_ENV || 'development',
  IS_PROD: env.NODE_ENV === 'production',
  PORT: Number(env.PORT) || 3000,
  SITE_URL: (env.SITE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  TRUST_PROXY: env.TRUST_PROXY === '1',
  DB_FILE: env.DB_FILE || path.join(ROOT, 'data', 'nova.db'),
  PUBLIC_DIR: path.join(ROOT, 'public'),
  UPLOAD_DIR: env.UPLOAD_DIR || path.join(ROOT, 'public', 'uploads'),
  SESSION_TTL_MS: 8 * 60 * 60 * 1000,
  MAX_PHOTO_BYTES: 5 * 1024 * 1024,
  MAX_PHOTOS_PER_UPLOAD: 10,

  // Coordonnées affichées sur le site. À renseigner dans le fichier .env.
  COMPANY: {
    nom: env.COMPANY_NAME || 'Nova Immobilier',
    ville: 'Yaoundé',
    pays: 'Cameroun',
    telephone: (env.COMPANY_PHONE || '+237 681 656 221').trim(),
    whatsapp: (env.COMPANY_WHATSAPP || '237681656221').replace(/\D/g, ''), // chiffres uniquement, ex. 237600000000
    email: (env.COMPANY_EMAIL || 'novafoncier@gmail.com').trim(),
    site: (env.COMPANY_SITE || 'www.novafoncier.com').trim(),
    adresse: (env.COMPANY_ADDRESS || 'Yaoundé, Cameroun').trim(),
  },
};
