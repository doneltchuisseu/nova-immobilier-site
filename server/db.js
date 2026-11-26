'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    ${file === ':memory:' ? '' : 'PRAGMA journal_mode = WAL;'}

    CREATE TABLE IF NOT EXISTS terrains (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      reference        TEXT,
      titre            TEXT NOT NULL,
      quartier         TEXT NOT NULL,
      ville            TEXT NOT NULL DEFAULT 'Yaoundé',
      superficie_m2    INTEGER NOT NULL,
      prix_fcfa        INTEGER,
      statut           TEXT NOT NULL DEFAULT 'disponible'
                       CHECK (statut IN ('disponible', 'reserve', 'vendu')),
      description      TEXT NOT NULL DEFAULT '',
      caracteristiques TEXT NOT NULL DEFAULT '[]',
      publie           INTEGER NOT NULL DEFAULT 1,
      created_at       TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS terrain_photos (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      terrain_id INTEGER NOT NULL REFERENCES terrains(id) ON DELETE CASCADE,
      fichier    TEXT NOT NULL,
      ordre      INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS admins (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      admin_id   INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demandes_visite (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      terrain_id      INTEGER REFERENCES terrains(id) ON DELETE SET NULL,
      nom             TEXT NOT NULL,
      telephone       TEXT NOT NULL,
      email           TEXT,
      date_souhaitee  TEXT,
      message         TEXT,
      statut          TEXT NOT NULL DEFAULT 'nouvelle' CHECK (statut IN ('nouvelle', 'traitee')),
      created_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      nom        TEXT NOT NULL,
      email      TEXT,
      telephone  TEXT,
      sujet      TEXT,
      message    TEXT NOT NULL,
      lu         INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS interets (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      terrain_id  INTEGER REFERENCES terrains(id) ON DELETE CASCADE,
      nom         TEXT NOT NULL,
      telephone   TEXT NOT NULL,
      email       TEXT,
      message     TEXT,
      statut      TEXT NOT NULL DEFAULT 'nouveau' CHECK (statut IN ('nouveau', 'traite')),
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_terrains_publie ON terrains(publie, statut);
    CREATE INDEX IF NOT EXISTS idx_photos_terrain ON terrain_photos(terrain_id, ordre);
  `);
  return db;
}

module.exports = { openDb };
