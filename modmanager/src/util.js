'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// SHA-256 einer Datei (gestreamt, auch für große Dateien).
function sha256Datei(datei) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(datei);
    s.on('error', reject);
    s.on('data', (d) => h.update(d));
    s.on('end', () => resolve(h.digest('hex')));
  });
}

function sha256Puffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// Verbindet basis + relativ und stellt sicher, dass das Ergebnis INNERHALB von basis bleibt
// (Schutz gegen „../“-Tricks in ZIP-Dateien oder im Katalog).
function sichererPfad(basis, relativ) {
  const rel = String(relativ || '').replace(/\\/g, '/');
  if (rel.includes('\0')) throw new Error('Ungültiger Pfad');
  if (path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) throw new Error(`Absoluter Pfad nicht erlaubt: ${relativ}`);
  const voll = path.resolve(basis, rel);
  const b = path.resolve(basis);
  const r = path.relative(b, voll);
  if (r === '' ) return voll;
  if (r.startsWith('..') || path.isAbsolute(r)) throw new Error(`Pfad verlässt den Zielordner: ${relativ}`);
  return voll;
}

// Kleinbuchstaben, Ziffern, Bindestriche – für IDs und Release-Tags.
function slug(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function istGueltigeVersion(v) {
  return /^[0-9]+(\.[0-9]+){0,3}([-+][0-9A-Za-z.-]+)?$/.test(String(v || ''));
}

// Vergleicht „1.2.10“ mit „1.2.9“ usw. (>0: a neuer)
function vergleicheVersion(a, b) {
  const pa = String(a).split(/[-+]/)[0].split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split(/[-+]/)[0].split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

// JSON atomar schreiben (erst temporäre Datei, dann umbenennen) – nie halbe Dateien.
function schreibeJsonAtomar(datei, daten) {
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  const tmp = `${datei}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(daten, null, 2));
  fs.renameSync(tmp, datei);
}

function leseJson(datei, standard) {
  try { return JSON.parse(fs.readFileSync(datei, 'utf8')); } catch { return standard; }
}

function groesseText(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

module.exports = { sha256Datei, sha256Puffer, sichererPfad, slug, istGueltigeVersion, vergleicheVersion, schreibeJsonAtomar, leseJson, groesseText };
