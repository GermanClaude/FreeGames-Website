'use strict';
// Admin-Bereich: nur du kannst Mods hochladen.
//
// So ist das abgesichert (ehrlich erklärt):
// - In der App steckt KEIN Passwort und KEIN Schlüssel. Wer die .exe auseinandernimmt, findet nichts.
// - Hochladen geht nur mit einem GitHub-Token, das Schreibrechte auf das Mod-Repo hat. Das hat nur dein Konto.
// - Das Token wird beim Einrichten mit DEINEM Admin-Passwort verschlüsselt (scrypt + AES-256-GCM) und nur auf
//   deinem PC gespeichert. Danach reicht das Passwort. Ohne Passwort ist die Datei wertlos.
// - Gibt jemand anderes irgendein Passwort ein, passiert nichts: auf seinem PC liegt kein Token, und ein eigenes
//   Token hätte keine Schreibrechte auf dein Repo – GitHub lehnt das ab.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { sha256Datei, slug, istGueltigeVersion, schreibeJsonAtomar, leseJson } = require('./util');
const { pruefeMod, leererKatalog, KATEGORIEN } = require('./catalog');
const { USER_AGENT } = require('./http');

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

function verschluessele(token, passwort) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(passwort, salt, 32, SCRYPT);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(token, 'utf8'), c.final()]);
  return { v: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}

function entschluessele(box, passwort) {
  const key = crypto.scryptSync(passwort, Buffer.from(box.salt, 'base64'), 32, SCRYPT);
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
  d.setAuthTag(Buffer.from(box.tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]).toString('utf8');
}

// GitHub erlaubt in Asset-Namen nicht alles – wir machen sie vorher sauber.
function assetName(datei) {
  const ext = path.extname(datei).toLowerCase().replace(/[^a-z0-9.]/g, '');
  const basis = path.basename(datei, path.extname(datei)).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'datei';
  return (basis + ext).slice(0, 120);
}

class Admin {
  constructor({ config, datenOrdner, fetchFn }) {
    this.config = config;
    this.fetchFn = fetchFn;
    this.datei = path.join(datenOrdner, 'admin.json');
    this.token = null;
    this.login = null;
    this.fehlversuche = 0;
    this.gesperrtBis = 0;
  }

  status() {
    const box = leseJson(this.datei, null);
    return { eingerichtet: !!box, angemeldet: !!this.token, login: this.login || (box && box.login) || null, repo: `${this.config.owner}/${this.config.repo}` };
  }

  async gh(methode, pfad, { body, token = this.token, basis = this.config.api, headers = {}, roh = false } = {}) {
    if (!token) throw new Error('Nicht als Admin angemeldet.');
    const r = await this.fetchFn(`${basis}${pfad}`, {
      method: methode,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': USER_AGENT, ...(body && !roh ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : roh ? body : JSON.stringify(body),
      ...(roh ? { duplex: 'half' } : {}),
    });
    const text = await r.text();
    let j = null;
    try { j = text ? JSON.parse(text) : null; } catch { j = { message: text }; }
    if (!r.ok) {
      const e = new Error(`GitHub: ${j && j.message ? j.message : 'Fehler'} (HTTP ${r.status})`);
      e.status = r.status;
      throw e;
    }
    return j;
  }

  async pruefeToken(token) {
    const { owner, repo } = this.config;
    let info;
    try { info = await this.gh('GET', `/repos/${owner}/${repo}`, { token }); } catch (e) {
      if (e.status === 401) throw new Error('Das Token ist ungültig oder abgelaufen.');
      if (e.status === 404) throw new Error(`Das Repo ${owner}/${repo} gibt es nicht (oder das Token darf es nicht sehen). Bitte auf GitHub anlegen – öffentlich, damit alle die Mods laden können.`);
      throw e;
    }
    if (!info.permissions || !info.permissions.push) throw new Error(`Dieses Token hat keine Schreibrechte auf ${owner}/${repo}. Admin geht nur mit dem Konto, dem das Repo gehört.`);
    let login = owner;
    try { login = (await this.gh('GET', '/user', { token })).login || owner; } catch { /* Fine-grained-Token ohne Profilrecht: egal */ }
    return { login, privat: !!info.private };
  }

  async einrichten({ token, passwort }) {
    token = String(token || '').trim();
    if (!token) throw new Error('Bitte das GitHub-Token eingeben.');
    if (String(passwort || '').length < 10) throw new Error('Das Admin-Passwort muss mindestens 10 Zeichen haben.');
    const { login, privat } = await this.pruefeToken(token);
    schreibeJsonAtomar(this.datei, { ...verschluessele(token, passwort), login, repo: `${this.config.owner}/${this.config.repo}`, erstellt: new Date().toISOString() });
    this.token = token;
    this.login = login;
    return { ...this.status(), warnung: privat ? 'Achtung: Das Mod-Repo ist privat – andere können die Mods dann NICHT laden. Bitte auf öffentlich stellen.' : null };
  }

  async anmelden(passwort) {
    const box = leseJson(this.datei, null);
    if (!box) throw new Error('Auf diesem PC ist kein Admin eingerichtet.');
    const jetzt = Date.now();
    if (jetzt < this.gesperrtBis) throw new Error(`Zu viele Fehlversuche – bitte ${Math.ceil((this.gesperrtBis - jetzt) / 1000)} s warten.`);
    let token;
    try { token = entschluessele(box, String(passwort || '')); } catch {
      this.fehlversuche++;
      if (this.fehlversuche >= 5) { this.gesperrtBis = jetzt + 30000 * (this.fehlversuche - 4); }
      throw new Error('Falsches Passwort.');
    }
    this.fehlversuche = 0;
    await this.pruefeToken(token);
    this.token = token;
    this.login = box.login;
    return this.status();
  }

  abmelden() { this.token = null; return this.status(); }

  zuruecksetzen() { this.token = null; fs.rmSync(this.datei, { force: true }); return this.status(); }

  // ---------- Katalog im Repo lesen/schreiben ----------
  async holeKatalog() {
    const { owner, repo, branch } = this.config;
    try {
      const j = await this.gh('GET', `/repos/${owner}/${repo}/contents/katalog.json?ref=${encodeURIComponent(branch)}`);
      let inhalt = j.content;
      if (!inhalt && j.sha) inhalt = (await this.gh('GET', `/repos/${owner}/${repo}/git/blobs/${j.sha}`)).content;
      return { katalog: JSON.parse(Buffer.from(inhalt, 'base64').toString('utf8')), sha: j.sha };
    } catch (e) {
      if (e.status === 404) return { katalog: null, sha: null };
      throw e;
    }
  }

  async aendereKatalog(nachricht, aenderung) {
    const { owner, repo, branch } = this.config;
    for (let versuch = 0; versuch < 3; versuch++) {
      const { katalog, sha } = await this.holeKatalog();
      const k = katalog || leererKatalog();
      k.spiele = k.spiele || [];
      k.mods = k.mods || [];
      await aenderung(k);
      k.aktualisiert = new Date().toISOString();
      try {
        await this.gh('PUT', `/repos/${owner}/${repo}/contents/katalog.json`, {
          body: { message: nachricht, content: Buffer.from(JSON.stringify(k, null, 2) + '\n').toString('base64'), branch, ...(sha ? { sha } : {}) },
        });
        return k;
      } catch (e) {
        if ((e.status === 409 || e.status === 422) && versuch < 2) continue; // gleichzeitig geändert → neu versuchen
        throw e;
      }
    }
    throw new Error('Katalog konnte nicht gespeichert werden.');
  }

  async ladeAssetHoch(releaseId, datei, name, beiFortschritt) {
    const { owner, repo } = this.config;
    const groesse = fs.statSync(datei).size;
    let gesendet = 0;
    const strom = fs.createReadStream(datei);
    strom.on('data', (c) => { gesendet += c.length; beiFortschritt && beiFortschritt(gesendet, groesse); });
    return this.gh('POST', `/repos/${owner}/${repo}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`, {
      basis: this.config.uploads, roh: true, body: Readable.toWeb(strom),
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(groesse) },
    });
  }

  // Lädt eine Mod (neu oder neue Version) hoch: Release anlegen → Dateien hoch → Katalog-Eintrag.
  async veroeffentliche(eingabe, beiFortschritt = () => {}) {
    const { owner, repo, branch } = this.config;
    const e = eingabe || {};
    const spielId = String(e.spiel || '');
    const modSlug = e.modId ? String(e.modId).split('/')[1] : slug(e.name);
    const id = `${spielId}/${modSlug}`;
    if (!spielId) throw new Error('Bitte ein Spiel wählen.');
    if (!modSlug) throw new Error('Bitte einen Namen eingeben.');
    if (!istGueltigeVersion(e.version)) throw new Error('Version bitte wie 1.0.0 angeben.');
    if (!KATEGORIEN[e.kategorie]) throw new Error('Bitte eine Kategorie wählen.');
    if (!Array.isArray(e.dateien) || !e.dateien.length) throw new Error('Bitte mindestens eine Datei hinzufügen.');
    if (e.kategorie === 'cheat' && !e.nurEinzelspieler) throw new Error('Cheat-Menüs gibt es hier nur für den Einzelspieler – bitte „Nur Einzelspieler“ anhaken.');
    for (const d of e.dateien) if (!fs.existsSync(d.pfad)) throw new Error(`Datei nicht gefunden: ${d.pfad}`);

    const tag = `mod--${spielId}--${modSlug}--v${e.version}`.replace(/[^A-Za-z0-9._-]/g, '-');
    try { await this.gh('GET', `/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`); throw Object.assign(new Error(`Version ${e.version} von „${e.name}“ gibt es schon – bitte die Versionsnummer erhöhen.`), { schonDa: true }); } catch (err) { if (err.schonDa) throw err; if (err.status !== 404) throw err; }

    beiFortschritt({ schritt: 'pruefsummen' });
    const dateien = [];
    const namen = new Set();
    for (const d of e.dateien) {
      let name = assetName(d.pfad);
      while (namen.has(name.toLowerCase())) name = `x-${name}`;
      namen.add(name.toLowerCase());
      const art = d.art || (/\.zip$/i.test(d.pfad) ? 'zip' : /\.exe$/i.test(d.pfad) ? 'exe' : 'datei');
      dateien.push({ pfad: d.pfad, name, art, ziel: d.ziel || (art === 'exe' ? '@werkzeuge' : '@spiel'), ausfuehren: art === 'exe' ? (d.ausfuehren || 'starter') : undefined, ersteEbeneUeberspringen: !!d.ersteEbeneUeberspringen, groesse: fs.statSync(d.pfad).size, sha256: await sha256Datei(d.pfad) });
    }

    // Leeres Repo? Dann zuerst den Katalog anlegen (Releases brauchen mindestens einen Commit).
    const { katalog: vorher } = await this.holeKatalog();
    if (!vorher) await this.aendereKatalog('Katalog angelegt', () => {});
    const spielName = e.spielName || ((vorher && vorher.spiele) || []).concat(e.spielInfo ? [e.spielInfo] : []).find((s) => s.id === spielId)?.name || spielId;

    beiFortschritt({ schritt: 'release' });
    const release = await this.gh('POST', `/repos/${owner}/${repo}/releases`, {
      body: { tag_name: tag, target_commitish: branch, name: `${spielName} – ${e.name} ${e.version}`, body: `${e.beschreibung || ''}\n\n_Hochgeladen mit AIs Wet Dream._`, draft: false, prerelease: false, make_latest: 'false' },
    });
    try {
      for (const [i, d] of dateien.entries()) {
        const asset = await this.ladeAssetHoch(release.id, d.pfad, d.name, (g, t) => beiFortschritt({ schritt: 'upload', datei: d.name, nr: i + 1, von: dateien.length, geladen: g, gesamt: t }));
        d.url = asset.browser_download_url;
        d.name = asset.name;
      }
      let bild = e.bildUrl || null;
      if (e.bildPfad && fs.existsSync(e.bildPfad)) {
        const a = await this.ladeAssetHoch(release.id, e.bildPfad, `vorschau-${assetName(e.bildPfad)}`, () => {});
        bild = a.browser_download_url;
      }
      beiFortschritt({ schritt: 'katalog' });
      const eintrag = {
        id, spiel: spielId, name: String(e.name).trim(), version: e.version, kategorie: e.kategorie,
        beschreibung: String(e.beschreibung || '').trim(), autor: e.autor || this.login || owner,
        nurEinzelspieler: !!e.nurEinzelspieler, abhaengigkeiten: (e.abhaengigkeiten || []).filter(Boolean),
        bild, veroeffentlicht: new Date().toISOString(), release: { id: release.id, tag },
        dateien: dateien.map(({ pfad, ...rest }) => rest),
      };
      const fehler = pruefeMod(eintrag);
      if (fehler.length) throw new Error(`Eintrag ungültig: ${fehler.join('; ')}`);
      return await this.aendereKatalog(`Mod ${eintrag.name} ${eintrag.version} (${spielName})`, (k) => {
        const alt = k.mods.find((m) => m.id === id);
        if (alt && alt.versteckt) eintrag.versteckt = true;
        k.mods = k.mods.filter((m) => m.id !== id);
        k.mods.push(eintrag);
        if (e.spielInfo && !k.spiele.some((s) => s.id === spielId)) k.spiele.push(e.spielInfo);
      });
    } catch (err) {
      // Aufräumen, damit keine halben Releases übrig bleiben.
      try { await this.gh('DELETE', `/repos/${owner}/${repo}/releases/${release.id}`); } catch { /* egal */ }
      try { await this.gh('DELETE', `/repos/${owner}/${repo}/git/refs/tags/${encodeURIComponent(tag)}`); } catch { /* egal */ }
      throw err;
    }
  }

  async setzeVersteckt(modId, versteckt) {
    return this.aendereKatalog(`${versteckt ? 'Versteckt' : 'Sichtbar'}: ${modId}`, (k) => {
      const m = k.mods.find((x) => x.id === modId);
      if (!m) throw new Error('Mod nicht im Katalog.');
      m.versteckt = !!versteckt;
    });
  }

  async bearbeite(modId, felder) {
    return this.aendereKatalog(`Bearbeitet: ${modId}`, (k) => {
      const m = k.mods.find((x) => x.id === modId);
      if (!m) throw new Error('Mod nicht im Katalog.');
      for (const f of ['name', 'beschreibung', 'kategorie', 'nurEinzelspieler', 'abhaengigkeiten']) if (felder[f] !== undefined) m[f] = felder[f];
      const fehler = pruefeMod(m);
      if (fehler.length) throw new Error(fehler.join('; '));
    });
  }

  async loesche(modId) {
    const { owner, repo } = this.config;
    let release = null;
    const k = await this.aendereKatalog(`Gelöscht: ${modId}`, (kat) => {
      const m = kat.mods.find((x) => x.id === modId);
      if (!m) throw new Error('Mod nicht im Katalog.');
      const brauchen = kat.mods.filter((x) => (x.abhaengigkeiten || []).includes(modId)).map((x) => x.name);
      if (brauchen.length) throw new Error(`Wird gebraucht von: ${brauchen.join(', ')}`);
      release = m.release;
      kat.mods = kat.mods.filter((x) => x.id !== modId);
    });
    if (release && release.id) {
      try { await this.gh('DELETE', `/repos/${owner}/${repo}/releases/${release.id}`); } catch { /* schon weg */ }
      try { await this.gh('DELETE', `/repos/${owner}/${repo}/git/refs/tags/${encodeURIComponent(release.tag)}`); } catch { /* schon weg */ }
    }
    return k;
  }

  async speichereSpiel(spiel) {
    const s = { ...spiel };
    s.id = slug(s.id || s.name);
    if (!s.id || !s.name) throw new Error('Spiel braucht einen Namen.');
    if (s.steam) s.steam = Number(s.steam) || undefined;
    for (const f of ['ordner', 'epicNamen', 'gogNamen']) if (typeof s[f] === 'string') s[f] = s[f].split(',').map((x) => x.trim()).filter(Boolean);
    if (s.ziele && typeof s.ziele !== 'object') throw new Error('Ziele ungültig.');
    for (const [name, rel] of Object.entries(s.ziele || {})) {
      if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`Zielname „${name}“: nur a-z, 0-9, -`);
      if (/(^|[\\/])\.\.([\\/]|$)/.test(rel) || /^([a-zA-Z]:|[\\/])/.test(rel)) throw new Error(`Ziel „${name}“ muss ein relativer Pfad im Spielordner sein.`);
    }
    delete s.eingebaut;
    return this.aendereKatalog(`Spiel: ${s.name}`, (k) => {
      k.spiele = k.spiele.filter((x) => x.id !== s.id);
      k.spiele.push(s);
    });
  }

  async loescheSpiel(spielId) {
    return this.aendereKatalog(`Spiel entfernt: ${spielId}`, (k) => {
      if (k.mods.some((m) => m.spiel === spielId)) throw new Error('Für dieses Spiel gibt es noch Mods – die zuerst löschen.');
      k.spiele = k.spiele.filter((x) => x.id !== spielId);
    });
  }
}

module.exports = { Admin, verschluessele, entschluessele, assetName };
