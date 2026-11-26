'use strict';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9 ()-]{6,25}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
    this.expose = true;
  }
}

function text(value, label, { max = 200, required = false } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new ValidationError(`${label} est invalide.`);
  const s = value.trim();
  if (!s) {
    if (required) throw new ValidationError(`${label} est obligatoire.`);
    return null;
  }
  if (s.length > max) throw new ValidationError(`${label} ne doit pas dépasser ${max} caractères.`);
  return s;
}

function integer(value, label, { min = 0, max = Number.MAX_SAFE_INTEGER, required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new ValidationError(`${label} est obligatoire.`);
    return null;
  }
  const digits = typeof value === 'number' ? String(value) : String(value).replace(/\s/g, '');
  if (!/^\d+$/.test(digits)) throw new ValidationError(`${label} doit être un nombre entier positif.`);
  const n = Number(digits);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new ValidationError(`${label} doit être compris entre ${min} et ${max}.`);
  }
  return n;
}

function email(value, label, { required = false } = {}) {
  const s = text(value, label, { max: 254, required });
  if (s === null) return null;
  if (!EMAIL_RE.test(s)) throw new ValidationError(`${label} n'est pas valide.`);
  return s.toLowerCase();
}

function phone(value, label, { required = false } = {}) {
  const s = text(value, label, { max: 25, required });
  if (s === null) return null;
  if (!PHONE_RE.test(s)) throw new ValidationError(`${label} n'est pas valide.`);
  return s;
}

function oneOf(value, list, label) {
  if (!list.includes(value)) throw new ValidationError(`${label} est invalide.`);
  return value;
}

function date(value, label) {
  const s = text(value, label, { max: 10 });
  if (s === null) return null;
  if (!DATE_RE.test(s) || Number.isNaN(Date.parse(s))) throw new ValidationError(`${label} est invalide.`);
  return s;
}

module.exports = { ValidationError, text, integer, email, phone, oneOf, date };
