'use strict';
// Installiert und entfernt Mods – so wie Vortex: Dateien an die richtige Stelle kopieren,
// alles protokollieren, überschriebene Originaldateien sichern und beim Deinstallieren zurücklegen.
// Kein DLL-Injecten: Mod-Loader (UE4SS, BepInEx, SKSE …) sind selbst ganz normale Mods im Katalog.
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const { spawn } = require('child_process');
const { ladeHerunter } = require('./http');
const { sichererPfad, slug, leseJson, schreibeJsonAtomar, sha256Datei, vergleicheVersion } = require('./util');
const { zielAufloesen } = require('./games');

class Installer {
  constructor({ datenOrdner, fetchFn, config }) {
    this.ordner = datenOrdner;
    this.fetchFn = fetchFn;
    this.config = config;
    this.zustandDatei = path.join(datenOrdner, 'zustand.json');
    this.z = leseJson(this.zustandDatei, {});
    this.z.spielPfade = this.z.spielPfade || {};
    this.z.installiert = this.z.installiert || {};
  }

  speichern() { schreibeJsonAtomar(this.zustandDatei, this.z); }

  setzeSpielPfad(spielId, pfad) {
    if (pfad) this.z.spielPfade[spielId] = pfad; else delete this.z.spielPfade[spielId];
    this.speichern();
  }

  installierte() { return this.z.installiert; }

  // Reihenfolge: erst Abhängigkeiten, dann die Mod selbst. Erkennt Kreise.
  plane(katalog, modId) {
    const reihe = [];
    const besucht = new Set();
    const aufStapel = new Set();
    const besuche = (id, von) => {
      if (besucht.has(id)) return;
      if (aufStapel.has(id)) throw new Error(`Abhängigkeits-Kreis bei ${id}`);
      const m = katalog.mod(id);
      if (!m) throw new Error(`„${id}“ wird von ${von || 'dir'} gebraucht, ist aber nicht im Katalog.`);
      aufStapel.add(id);
      for (const dep of m.abhaengigkeiten || []) besuche(dep, m.name);
      aufStapel.delete(id);
      besucht.add(id);
      reihe.push(m);
    };
    besuche(modId);
    return reihe;
  }

  besitzerVon(absPfad, ausser) {
    const n = path.resolve(absPfad).toLowerCase();
    for (const [id, eintrag] of Object.entries(this.z.installiert)) {
      if (id === ausser) continue;
      if ((eintrag.dateien || []).some((d) => path.resolve(d).toLowerCase() === n)) return id;
    }
    return null;
  }

  async installiere({ katalog, spiele, modId, pfadFuer, beiFortschritt = () => {} }) {
    const plan = this.plane(katalog, modId);
    const erledigt = [];
    const zuStarten = [];
    for (const m of plan) {
      const vorhanden = this.z.installiert[m.id];
      if (vorhanden && vorhanden.version === m.version && m.id !== modId) continue;
      if (vorhanden) await this.deinstalliere({ modId: m.id, erzwingen: true });
      const spiel = spiele.find((s) => s.id === m.spiel);
      if (!spiel) throw new Error(`Spiel „${m.spiel}“ ist unbekannt.`);
      const pfad = pfadFuer(m.spiel);
      if (!pfad || !fs.existsSync(pfad)) throw new Error(`Spielordner für ${spiel.name} fehlt – bitte zuerst den Spielordner wählen.`);
      const r = await this.installiereEinzeln({ mod: m, spiel, spielPfad: pfad, beiFortschritt });
      erledigt.push(m.id);
      zuStarten.push(...r.zuStarten);
    }
    return { installiert: erledigt, zuStarten };
  }

  async ladeDateien(mod, beiFortschritt) {
    const lokal = [];
    for (const [i, d] of mod.dateien.entries()) {
      const cache = path.join(this.ordner, 'downloads', d.sha256.slice(0, 2), d.sha256, path.basename(d.name));
      let ok = false;
      if (fs.existsSync(cache)) { try { ok = (await sha256Datei(cache)) === d.sha256; } catch { ok = false; } }
      if (!ok) {
        await ladeHerunter(this.fetchFn, {
          url: d.url, ziel: cache, sha256: d.sha256, groesse: d.groesse, erlaubteHosts: this.config.downloadHosts,
          beiFortschritt: (g, t) => beiFortschritt({ mod: mod.id, schritt: 'download', datei: d.name, nr: i + 1, von: mod.dateien.length, geladen: g, gesamt: t }),
        });
      }
      lokal.push({ ...d, lokal: cache });
    }
    return lokal;
  }

  async installiereEinzeln({ mod, spiel, spielPfad, beiFortschritt }) {
    const dateien = await this.ladeDateien(mod, beiFortschritt);
    beiFortschritt({ mod: mod.id, schritt: 'installieren' });
    const werkzeugOrdner = path.join(this.ordner, 'werkzeuge', slug(mod.id.replace('/', '-')));

    // 1) Plan aller Schreibvorgänge erstellen (noch nichts anfassen).
    const ops = [];
    for (const d of dateien) {
      const standardZiel = d.art === 'exe' ? '@werkzeuge' : '@spiel';
      const z = zielAufloesen(spiel, d.ziel || standardZiel);
      const basis = z.art === 'werkzeuge' ? werkzeugOrdner : sichererPfad(spielPfad, z.rel);
      if (d.art === 'zip') {
        const zip = new AdmZip(d.lokal);
        let eintraege = zip.getEntries().filter((e) => !e.isDirectory);
        let praefix = '';
        if (d.ersteEbeneUeberspringen) {
          const ersten = new Set(eintraege.map((e) => e.entryName.replace(/\\/g, '/').split('/')[0]));
          if (ersten.size === 1 && eintraege.every((e) => e.entryName.replace(/\\/g, '/').includes('/'))) praefix = [...ersten][0] + '/';
        }
        eintraege = eintraege.filter((e) => !/(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(e.entryName));
        for (const e of eintraege) {
          const rel = e.entryName.replace(/\\/g, '/').slice(praefix.length);
          if (!rel) continue;
          ops.push({ ziel: sichererPfad(basis, rel), daten: () => e.getData() });
        }
      } else {
        const ziel = sichererPfad(basis, path.basename(d.name));
        ops.push({ ziel, kopie: d.lokal, starter: d.art === 'exe' && d.ausfuehren === 'starter', einmal: d.art === 'exe' && d.ausfuehren === 'einmal' });
      }
    }
    if (!ops.length) throw new Error(`${mod.name}: Das Paket enthält keine Dateien.`);

    // 2) Konflikte mit anderen Mods prüfen.
    const konflikte = new Map();
    for (const op of ops) {
      const b = this.besitzerVon(op.ziel, mod.id);
      if (b) konflikte.set(b, (konflikte.get(b) || 0) + 1);
    }
    if (konflikte.size) {
      const liste = [...konflikte].map(([id, n]) => `${this.z.installiert[id].name || id} (${n} Dateien)`).join(', ');
      throw new Error(`${mod.name} würde Dateien von anderen Mods überschreiben: ${liste}. Bitte diese zuerst deinstallieren.`);
    }

    // 3) Ausführen – bei einem Fehler wird alles zurückgerollt.
    const eintrag = { name: mod.name, spiel: mod.spiel, version: mod.version, kategorie: mod.kategorie, zeit: new Date().toISOString(), spielPfad, abhaengigkeiten: mod.abhaengigkeiten || [], dateien: [], ordner: [], backups: [], starter: [], werkzeugOrdner };
    const backupOrdner = path.join(this.ordner, 'backups', slug(mod.id.replace('/', '-')) + '-' + Date.now());
    const zuStarten = [];
    try {
      let n = 0;
      for (const op of ops) {
        // Fehlende Ordner anlegen und merken (damit sie beim Deinstallieren wieder verschwinden).
        const fehlend = [];
        let p = path.dirname(op.ziel);
        while (!fs.existsSync(p)) { fehlend.unshift(p); p = path.dirname(p); }
        for (const f of fehlend) { fs.mkdirSync(f); eintrag.ordner.push(f); }
        if (fs.existsSync(op.ziel)) {
          if (fs.statSync(op.ziel).isDirectory()) throw new Error(`An ${op.ziel} liegt ein Ordner – Datei kann nicht installiert werden.`);
          const sicher = path.join(backupOrdner, String(n++));
          fs.mkdirSync(backupOrdner, { recursive: true });
          fs.copyFileSync(op.ziel, sicher);
          eintrag.backups.push({ pfad: op.ziel, backup: sicher });
        }
        if (op.kopie) fs.copyFileSync(op.kopie, op.ziel); else fs.writeFileSync(op.ziel, op.daten());
        eintrag.dateien.push(op.ziel);
        if (op.starter) eintrag.starter.push(op.ziel);
        if (op.einmal) { eintrag.starter.push(op.ziel); zuStarten.push({ mod: mod.id, pfad: op.ziel, name: path.basename(op.ziel) }); }
      }
    } catch (e) {
      this.entferneEintrag(eintrag);
      throw e;
    }
    this.z.installiert[mod.id] = eintrag;
    this.speichern();
    return { zuStarten };
  }

  // Dateien löschen, Originale zurücklegen, angelegte Ordner (wenn leer) entfernen.
  entferneEintrag(eintrag) {
    const probleme = [];
    for (const d of eintrag.dateien || []) { try { fs.rmSync(d, { force: true }); } catch (e) { probleme.push(e.message); } }
    for (const b of eintrag.backups || []) {
      try { fs.mkdirSync(path.dirname(b.pfad), { recursive: true }); fs.copyFileSync(b.backup, b.pfad); fs.rmSync(b.backup, { force: true }); } catch (e) { probleme.push(e.message); }
    }
    for (const o of [...(eintrag.ordner || [])].reverse()) {
      try { if (fs.existsSync(o) && fs.readdirSync(o).length === 0) fs.rmdirSync(o); } catch { /* nicht leer: bleibt */ }
    }
    if (eintrag.backups && eintrag.backups[0]) { try { fs.rmSync(path.dirname(eintrag.backups[0].backup), { recursive: true, force: true }); } catch { /* egal */ } }
    if (eintrag.werkzeugOrdner && eintrag.werkzeugOrdner.startsWith(path.join(this.ordner, 'werkzeuge'))) {
      try { if (fs.existsSync(eintrag.werkzeugOrdner) && fs.readdirSync(eintrag.werkzeugOrdner).length === 0) fs.rmdirSync(eintrag.werkzeugOrdner); } catch { /* egal */ }
    }
    return probleme;
  }

  abhaengige(modId) {
    return Object.entries(this.z.installiert).filter(([, e]) => (e.abhaengigkeiten || []).includes(modId)).map(([id, e]) => e.name || id);
  }

  async deinstalliere({ modId, erzwingen = false }) {
    const eintrag = this.z.installiert[modId];
    if (!eintrag) throw new Error('Diese Mod ist nicht installiert.');
    const brauchen = this.abhaengige(modId);
    if (brauchen.length && !erzwingen) throw new Error(`Wird noch gebraucht von: ${brauchen.join(', ')}. Diese zuerst deinstallieren.`);
    const probleme = this.entferneEintrag(eintrag);
    delete this.z.installiert[modId];
    this.speichern();
    return { probleme };
  }

  updates(katalog) {
    return Object.entries(this.z.installiert)
      .map(([id, e]) => ({ id, e, m: katalog.mod(id) }))
      .filter(({ e, m }) => m && vergleicheVersion(m.version, e.version) > 0)
      .map(({ id, e, m }) => ({ id, name: m.name, alt: e.version, neu: m.version }));
  }

  // Startet eine EXE einer installierten Mod (nur solche, die die App selbst installiert hat).
  starte(modId, pfad) {
    const e = this.z.installiert[modId];
    if (!e || !(e.starter || []).some((p) => path.resolve(p) === path.resolve(pfad))) throw new Error('Diese Datei gehört zu keiner installierten Mod.');
    if (!fs.existsSync(pfad)) throw new Error('Datei nicht gefunden – Mod bitte neu installieren.');
    const kind = spawn(pfad, [], { cwd: path.dirname(pfad), detached: true, stdio: 'ignore', windowsHide: false });
    kind.on('error', () => {});
    kind.unref();
  }
}

module.exports = { Installer };
