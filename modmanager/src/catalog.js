'use strict';
// Der Katalog (katalog.json im Mod-Repo) listet alle Spiele-Profile und Mods.
// Format siehe README.md („Katalog-Format“) – so kann auch Nova Mods eintragen.
const path = require('path');
const { holeJson } = require('./http');
const { leseJson, schreibeJsonAtomar, istGueltigeVersion } = require('./util');
const { KATALOG_FORMAT } = require('./config');

const KATEGORIEN = {
  mod: 'Mod',
  cheat: 'Cheat-Menü',
  multiplayer: 'Mehrspieler',
  loader: 'Mod-Loader',
  werkzeug: 'Werkzeug',
  grafik: 'Grafik',
};

function leererKatalog() {
  return { format: KATALOG_FORMAT, name: 'AIs Wet Dream', aktualisiert: new Date().toISOString(), manager: null, spiele: [], mods: [] };
}

// Prüft einen Mod-Eintrag. Gibt eine Liste mit Fehlern zurück (leer = in Ordnung).
function pruefeMod(m) {
  const f = [];
  if (!m || typeof m !== 'object') return ['Kein Objekt'];
  if (!/^[a-z0-9-]+\/[a-z0-9-]+$/.test(m.id || '')) f.push('id muss „spiel/mod-name“ sein (nur a-z, 0-9, -)');
  if (!m.spiel) f.push('spiel fehlt');
  if (m.id && m.spiel && !m.id.startsWith(m.spiel + '/')) f.push('id muss mit der Spiel-id beginnen');
  if (!m.name) f.push('name fehlt');
  if (!istGueltigeVersion(m.version)) f.push('version ungültig (z. B. 1.0.0)');
  if (!KATEGORIEN[m.kategorie]) f.push(`kategorie unbekannt: ${m.kategorie}`);
  if (!Array.isArray(m.dateien) || !m.dateien.length) f.push('dateien fehlen');
  for (const d of m.dateien || []) {
    if (!d.name || !d.url) f.push('Datei ohne name/url');
    if (!/^[0-9a-f]{64}$/.test(d.sha256 || '')) f.push(`Datei ${d.name}: sha256 fehlt/ungültig`);
    if (!['zip', 'datei', 'exe'].includes(d.art)) f.push(`Datei ${d.name}: art muss zip, datei oder exe sein`);
    if (d.ausfuehren && !['nie', 'einmal', 'starter'].includes(d.ausfuehren)) f.push(`Datei ${d.name}: ausfuehren muss nie, einmal oder starter sein`);
  }
  return f;
}

class Katalog {
  constructor({ config, fetchFn, datenOrdner }) {
    this.config = config;
    this.fetchFn = fetchFn;
    this.cacheDatei = path.join(datenOrdner, 'katalog-cache.json');
    this.daten = leseJson(this.cacheDatei, null);
    this.quelle = this.daten ? 'cache' : 'leer';
    this.fehler = null;
  }

  async laden() {
    try {
      const j = await holeJson(this.fetchFn, `${this.config.katalogUrl}?t=${Date.now()}`);
      if (!j || !Array.isArray(j.mods)) throw new Error('Katalog hat ein falsches Format');
      if (j.format > KATALOG_FORMAT) this.fehler = 'Der Katalog ist neuer als diese App – bitte AIs Wet Dream aktualisieren.';
      else this.fehler = null;
      this.daten = j;
      this.quelle = 'online';
      schreibeJsonAtomar(this.cacheDatei, j);
    } catch (e) {
      this.fehler = e.status === 404
        ? 'Noch kein Katalog online (der Admin hat noch nichts hochgeladen).'
        : `Katalog konnte nicht geladen werden: ${e.message}${this.daten ? ' – zeige gespeicherte Fassung.' : ''}`;
      if (!this.daten) { this.daten = leererKatalog(); this.quelle = 'leer'; }
    }
    return this.daten;
  }

  // Direkt übernehmen (z. B. nach einem Admin-Upload, damit man nicht auf den CDN-Cache warten muss).
  setze(j) {
    this.daten = j;
    this.quelle = 'online';
    this.fehler = null;
    schreibeJsonAtomar(this.cacheDatei, j);
  }

  mods({ mitVersteckten = false } = {}) {
    return (this.daten?.mods || []).filter((m) => mitVersteckten || !m.versteckt).filter((m) => pruefeMod(m).length === 0);
  }

  mod(id) { return (this.daten?.mods || []).find((m) => m.id === id) || null; }
}

module.exports = { Katalog, KATEGORIEN, pruefeMod, leererKatalog };
