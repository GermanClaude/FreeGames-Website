'use strict';
// Netzwerk: Katalog laden und Dateien herunterladen (mit Fortschritt, Host-Prüfung und SHA-256).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const USER_AGENT = 'AIs-Wet-Dream-ModManager';

function pruefeHost(url, erlaubte) {
  let u;
  try { u = new URL(url); } catch { throw new Error(`Ungültige Adresse: ${url}`); }
  const lokal = ['127.0.0.1', 'localhost'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(lokal && erlaubte.includes(u.host))) throw new Error(`Nur HTTPS-Downloads sind erlaubt: ${url}`);
  if (!erlaubte.includes(u.hostname) && !erlaubte.includes(u.host)) throw new Error(`Download von ${u.hostname} ist nicht erlaubt.`);
  return u;
}

async function holeJson(fetchFn, url, { headers = {}, timeoutMs = 20000 } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchFn(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers }, signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) { const e = new Error(`HTTP ${r.status} bei ${url}`); e.status = r.status; throw e; }
    return await r.json();
  } finally { clearTimeout(t); }
}

// Lädt url nach ziel. Prüft Größe und SHA-256; bei Abweichung wird die Datei gelöscht.
async function ladeHerunter(fetchFn, { url, ziel, sha256, groesse, erlaubteHosts, beiFortschritt }) {
  pruefeHost(url, erlaubteHosts);
  fs.mkdirSync(path.dirname(ziel), { recursive: true });
  const tmp = `${ziel}.teil`;
  const r = await fetchFn(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow' });
  if (!r.ok || !r.body) throw new Error(`Download fehlgeschlagen (HTTP ${r.status}): ${path.basename(ziel)}`);
  const gesamt = Number(r.headers.get('content-length')) || Number(groesse) || 0;
  const h = crypto.createHash('sha256');
  const out = fs.createWriteStream(tmp);
  let geladen = 0;
  let letzte = 0;
  try {
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value);
      h.update(buf);
      geladen += buf.length;
      if (!out.write(buf)) await new Promise((res) => out.once('drain', res));
      const jetzt = Date.now();
      if (beiFortschritt && (jetzt - letzte > 150)) { letzte = jetzt; beiFortschritt(geladen, gesamt); }
    }
    await new Promise((res, rej) => out.end((e) => (e ? rej(e) : res())));
  } catch (e) {
    out.destroy();
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  if (beiFortschritt) beiFortschritt(geladen, gesamt || geladen);
  const ist = h.digest('hex');
  if (sha256 && ist !== String(sha256).toLowerCase()) {
    fs.rmSync(tmp, { force: true });
    throw new Error(`Prüfsumme stimmt nicht – Datei „${path.basename(ziel)}“ wurde verworfen (beschädigt oder manipuliert).`);
  }
  if (groesse && Number(groesse) !== geladen) {
    fs.rmSync(tmp, { force: true });
    throw new Error(`Dateigröße stimmt nicht bei „${path.basename(ziel)}“.`);
  }
  fs.renameSync(tmp, ziel);
  return { sha256: ist, groesse: geladen };
}

module.exports = { USER_AGENT, pruefeHost, holeJson, ladeHerunter };
