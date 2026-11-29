'use strict';
// AIs Wet Dream – Hauptprozess (Electron). Hier passiert alles mit Dateien und Netzwerk;
// die Oberfläche (ui/) darf nur über die freigegebenen Funktionen in preload.js zugreifen.
const { app, BrowserWindow, ipcMain, dialog, shell, net, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { APP_NAME, ladeConfig } = require('./src/config');
const { Katalog, KATEGORIEN } = require('./src/catalog');
const { spieleZusammenfuehren, erkenneInstallierte, ordneZu } = require('./src/games');
const { Installer } = require('./src/installer');
const { Admin } = require('./src/admin');
const { vergleicheVersion } = require('./src/util');

if (process.env.AWD_DATA_DIR && !app.isPackaged) app.setPath('userData', path.resolve(process.env.AWD_DATA_DIR));
app.setName(APP_NAME);

if (!app.requestSingleInstanceLock()) { app.quit(); }

const config = ladeConfig({ istGepackt: app.isPackaged });
let fenster = null;
let katalog;
let installer;
let admin;
let erkannt = [];
let zuordnung = {};
let beschaeftigt = false;
const gewaehlteDateien = new Map(); // id → Pfad (die Oberfläche bekommt nie freie Pfad-Rechte)

// Downloads für alle Nutzer über Chromiums Netzwerk (beachtet System-Proxy und Zertifikate).
const nutzerFetch = (url, opts) => net.fetch(url, opts);
// Admin-Uploads über Node (Datei-Streams als Body).
const adminFetch = (url, opts) => globalThis.fetch(url, opts);

function sende(kanal, daten) { if (fenster && !fenster.isDestroyed()) fenster.webContents.send(kanal, daten); }

function spiele() { return spieleZusammenfuehren(katalog.daten && katalog.daten.spiele); }

function pfadFuer(spielId) {
  return installer.z.spielPfade[spielId] || (zuordnung[spielId] && zuordnung[spielId].pfad) || null;
}

async function erkenne() {
  erkannt = await erkenneInstallierte();
  zuordnung = ordneZu(spiele(), erkannt);
}

function zustand() {
  const sp = spiele().map((s) => ({
    ...s,
    pfad: pfadFuer(s.id),
    quelle: installer.z.spielPfade[s.id] ? 'manuell' : (zuordnung[s.id] ? zuordnung[s.id].quelle : null),
    appid: zuordnung[s.id] ? zuordnung[s.id].appid : s.steam,
  }));
  const adm = admin.status();
  const mods = katalog.mods({ mitVersteckten: adm.angemeldet });
  const bekannteIds = new Set(sp.map((s) => s.id));
  const manager = katalog.daten && katalog.daten.manager;
  return {
    app: { name: APP_NAME, version: app.getVersion(), repo: `${config.owner}/${config.repo}`, repoUrl: config.repoUrl, entwicklung: config.entwicklung, plattform: process.platform },
    managerUpdate: manager && manager.version && vergleicheVersion(manager.version, app.getVersion()) > 0 ? manager : null,
    katalog: { quelle: katalog.quelle, fehler: katalog.fehler, aktualisiert: katalog.daten && katalog.daten.aktualisiert },
    kategorien: KATEGORIEN,
    spiele: sp,
    mods,
    installiert: installer.installierte(),
    updates: installer.updates(katalog),
    admin: adm,
    unbekannteInstallationen: adm.angemeldet ? erkannt.filter((g) => !Object.values(zuordnung).some((z) => z.pfad === g.pfad) && !bekannteIds.has(g.ordner)) : [],
  };
}

function exklusiv(fn) {
  return async (...args) => {
    if (beschaeftigt) throw new Error('Bitte warten – es läuft schon ein Vorgang.');
    beschaeftigt = true;
    try { return await fn(...args); } finally { beschaeftigt = false; }
  };
}

// Fehler als lesbare Meldung zur Oberfläche schicken.
function handle(kanal, fn) {
  ipcMain.handle(kanal, async (_e, ...args) => {
    try { return { ok: true, daten: await fn(...args) }; } catch (e) { return { ok: false, fehler: e && e.message ? e.message : String(e) }; }
  });
}

function registriereIpc() {
  handle('zustand', async () => zustand());
  handle('katalog:laden', async () => { await katalog.laden(); zuordnung = ordneZu(spiele(), erkannt); return zustand(); });
  handle('spiele:erkennen', async () => { await erkenne(); return zustand(); });

  handle('spiel:ordner-waehlen', async (spielId) => {
    const sp = spiele().find((s) => s.id === spielId);
    if (!sp) throw new Error('Unbekanntes Spiel');
    const r = await dialog.showOpenDialog(fenster, { title: `Spielordner von ${sp.name} wählen`, properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return zustand();
    const pfad = r.filePaths[0];
    if (sp.exe && !fs.existsSync(path.join(pfad, sp.exe))) {
      const w = await dialog.showMessageBox(fenster, { type: 'warning', buttons: ['Trotzdem verwenden', 'Abbrechen'], defaultId: 1, cancelId: 1, title: 'Ordner prüfen', message: `In diesem Ordner fehlt ${sp.exe}.`, detail: 'Normalerweise wählt man den Ordner, in dem das Spiel installiert ist (z. B. …\\steamapps\\common\\' + ((sp.ordner && sp.ordner[0]) || sp.name) + ').' });
      if (w.response !== 0) return zustand();
    }
    installer.setzeSpielPfad(spielId, pfad);
    return zustand();
  });
  handle('spiel:ordner-zuruecksetzen', async (spielId) => { installer.setzeSpielPfad(spielId, null); return zustand(); });
  handle('spiel:ordner-oeffnen', async (spielId) => { const p = pfadFuer(spielId); if (p) await shell.openPath(p); return true; });
  handle('spiel:starten', async (spielId) => {
    const sp = spiele().find((s) => s.id === spielId);
    const p = pfadFuer(spielId);
    const appid = (zuordnung[spielId] && zuordnung[spielId].appid) || (sp && sp.steam);
    if (zuordnung[spielId] && zuordnung[spielId].quelle === 'Steam' && appid) { await shell.openExternal(`steam://rungameid/${Number(appid)}`); return true; }
    if (sp && sp.exe && p && fs.existsSync(path.join(p, sp.exe))) { const f = await shell.openPath(path.join(p, sp.exe)); if (f) throw new Error(f); return true; }
    throw new Error('Spiel kann nicht direkt gestartet werden – bitte über den Launcher starten.');
  });

  handle('mod:installieren', exklusiv(async (modId) => {
    const r = await installer.installiere({ katalog, spiele: spiele(), modId, pfadFuer, beiFortschritt: (f) => sende('fortschritt', f) });
    sende('fortschritt', null);
    return { ...r, zustand: zustand() };
  }));
  handle('mod:deinstallieren', exklusiv(async (modId) => { const r = await installer.deinstalliere({ modId }); return { ...r, zustand: zustand() }; }));
  handle('mod:starten', async (modId, pfad) => { installer.starte(modId, pfad); return true; });
  handle('mod:werkzeugordner', async (modId) => { const e = installer.installierte()[modId]; if (e && e.werkzeugOrdner && fs.existsSync(e.werkzeugOrdner)) await shell.openPath(e.werkzeugOrdner); return true; });

  handle('link:oeffnen', async (url) => {
    const u = new URL(String(url));
    if (u.protocol !== 'https:' || !['github.com', 'www.nexusmods.com', 'docs.github.com'].includes(u.hostname)) throw new Error('Link nicht erlaubt');
    await shell.openExternal(u.toString());
    return true;
  });

  // ---------- Admin ----------
  handle('admin:einrichten', async (daten) => admin.einrichten(daten || {}));
  handle('admin:anmelden', async (passwort) => { const s = await admin.anmelden(passwort); return s; });
  handle('admin:abmelden', async () => { admin.abmelden(); return zustand(); });
  handle('admin:zuruecksetzen', async () => {
    const w = await dialog.showMessageBox(fenster, { type: 'warning', buttons: ['Admin auf diesem PC entfernen', 'Abbrechen'], defaultId: 1, cancelId: 1, message: 'Gespeichertes Token und Passwort von diesem PC löschen?', detail: 'Die Mods im Katalog bleiben. Du kannst den Admin danach mit einem Token neu einrichten.' });
    if (w.response === 0) admin.zuruecksetzen();
    return zustand();
  });
  handle('admin:dateien-waehlen', async (art) => {
    if (!admin.status().angemeldet) throw new Error('Nicht angemeldet.');
    const bild = art === 'bild';
    const r = await dialog.showOpenDialog(fenster, {
      title: bild ? 'Vorschaubild wählen' : 'Mod-Dateien wählen',
      properties: bild ? ['openFile'] : ['openFile', 'multiSelections'],
      filters: bild ? [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] : [{ name: 'Mod-Dateien', extensions: ['zip', 'exe', 'dll', 'pak', 'esp', 'esm', 'lua', 'asi', 'ini', 'json', 'txt', '*'] }],
    });
    if (r.canceled) return [];
    return r.filePaths.map((p) => {
      const id = crypto.randomBytes(8).toString('hex');
      gewaehlteDateien.set(id, p);
      return { id, name: path.basename(p), groesse: fs.statSync(p).size };
    });
  });
  handle('admin:veroeffentlichen', exklusiv(async (form) => {
    const pfad = (id) => { const p = gewaehlteDateien.get(id); if (!p) throw new Error('Datei bitte neu auswählen.'); return p; };
    const sp = spiele().find((s) => s.id === form.spiel);
    const eingabe = {
      ...form,
      spielName: sp ? sp.name : form.spiel,
      dateien: (form.dateien || []).map((d) => ({ ...d, pfad: pfad(d.id) })),
      bildPfad: form.bildId ? pfad(form.bildId) : null,
    };
    const k = await admin.veroeffentliche(eingabe, (f) => sende('fortschritt', { ...f, admin: true }));
    sende('fortschritt', null);
    katalog.setze(k);
    return zustand();
  }));
  handle('admin:verstecken', async (modId, v) => { katalog.setze(await admin.setzeVersteckt(modId, v)); return zustand(); });
  handle('admin:bearbeiten', async (modId, felder) => { katalog.setze(await admin.bearbeite(modId, felder)); return zustand(); });
  handle('admin:loeschen', async (modId) => {
    const w = await dialog.showMessageBox(fenster, { type: 'warning', buttons: ['Endgültig löschen', 'Abbrechen'], defaultId: 1, cancelId: 1, message: 'Mod aus dem Katalog löschen?', detail: 'Das Release mit den Dateien wird auf GitHub ebenfalls gelöscht. Wer die Mod installiert hat, behält sie, bekommt aber keine Updates mehr.' });
    if (w.response !== 0) return zustand();
    katalog.setze(await admin.loesche(modId));
    return zustand();
  });
  handle('admin:spiel-speichern', async (spiel) => { katalog.setze(await admin.speichereSpiel(spiel)); zuordnung = ordneZu(spiele(), erkannt); return zustand(); });
  handle('admin:spiel-loeschen', async (spielId) => { katalog.setze(await admin.loescheSpiel(spielId)); return zustand(); });
  handle('admin:katalog-direkt', async () => { const { katalog: k } = await admin.holeKatalog(); if (k) katalog.setze(k); return zustand(); });
}

function erstelleFenster() {
  fenster = new BrowserWindow({
    width: 1320, height: 840, minWidth: 980, minHeight: 640,
    backgroundColor: '#0b0d12', title: APP_NAME, show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  Menu.setApplicationMenu(null);
  fenster.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  fenster.webContents.on('will-navigate', (e) => e.preventDefault());
  fenster.once('ready-to-show', () => fenster.show());
  fenster.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

app.on('second-instance', () => { if (fenster) { if (fenster.isMinimized()) fenster.restore(); fenster.focus(); } });

app.whenReady().then(async () => {
  const daten = app.getPath('userData');
  fs.mkdirSync(daten, { recursive: true });
  katalog = new Katalog({ config, fetchFn: nutzerFetch, datenOrdner: daten });
  installer = new Installer({ datenOrdner: daten, fetchFn: nutzerFetch, config });
  admin = new Admin({ config, datenOrdner: daten, fetchFn: adminFetch });
  registriereIpc();
  erstelleFenster();
  erkenne().catch(() => {});
});

app.on('window-all-closed', () => app.quit());
