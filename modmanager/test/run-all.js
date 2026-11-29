'use strict';
// Komplett-Test ohne Electron: Admin einrichten → Mods hochladen → als Nutzer Katalog laden →
// Spiel erkennen → installieren (mit Abhängigkeit) → Update → Deinstallieren (Originale zurück).
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert/strict');
const AdmZip = require('adm-zip');
const { starteMock } = require('./mock-github');
const { ladeConfig } = require('../src/config');
const { Katalog } = require('../src/catalog');
const { Admin, entschluessele } = require('../src/admin');
const { Installer } = require('../src/installer');
const { erkenneInstallierte, ordneZu, spieleZusammenfuehren, parseVdf } = require('../src/games');
const { sichererPfad } = require('../src/util');

let ok = 0;
async function test(name, fn) {
  try { await fn(); ok++; console.log(`  ✓ ${name}`); } catch (e) { console.error(`  ✗ ${name}\n    ${e.stack}`); process.exitCode = 1; throw e; }
}
async function wirft(fn, muster) {
  let fehler = null;
  try { await fn(); } catch (e) { fehler = e; }
  assert.ok(fehler, 'Fehler erwartet');
  if (muster) assert.match(fehler.message, muster);
  return fehler;
}

function bildeZip(datei, eintraege) {
  const z = new AdmZip();
  for (const [name, inhalt] of Object.entries(eintraege)) z.addFile(name, Buffer.from(inhalt));
  z.writeZip(datei);
  return datei;
}

function schnappschuss(ordner) {
  const out = {};
  (function lauf(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { out[path.relative(ordner, p) + '/'] = 'DIR'; lauf(p); } else out[path.relative(ordner, p)] = fs.readFileSync(p, 'utf8');
    }
  }(ordner));
  return out;
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'awd-test-'));
  const mock = await starteMock();
  const config = ladeConfig({ istGepackt: false, env: mock.env });
  const fetchFn = globalThis.fetch;
  console.log(`Test-Ordner: ${tmp}\nMock: ${mock.basis}`);

  // --- Falsches Steam + Hogwarts Legacy anlegen ---
  const steam = path.join(tmp, 'Steam');
  const spielOrdner = path.join(steam, 'steamapps', 'common', 'Hogwarts Legacy');
  fs.mkdirSync(path.join(spielOrdner, 'Phoenix', 'Binaries', 'Win64'), { recursive: true });
  fs.writeFileSync(path.join(spielOrdner, 'HogwartsLegacy.exe'), 'SPIEL');
  fs.writeFileSync(path.join(spielOrdner, 'Phoenix', 'Binaries', 'Win64', 'dwmapi.dll'), 'ORIGINAL-DLL');
  fs.writeFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"${steam.replace(/\\/g, '\\\\')}"\n\t\t"apps"\n\t\t{\n\t\t\t"990080"\t\t"1"\n\t\t}\n\t}\n}\n`);
  fs.writeFileSync(path.join(steam, 'steamapps', 'appmanifest_990080.acf'), '"AppState"\n{\n\t"appid"\t\t"990080"\n\t"name"\t\t"Hogwarts Legacy"\n\t"installdir"\t\t"Hogwarts Legacy"\n}\n');
  const original = schnappschuss(spielOrdner);

  // --- Testdateien ---
  const quellen = path.join(tmp, 'quellen');
  fs.mkdirSync(quellen);
  const loaderZip = bildeZip(path.join(quellen, 'UE4SS_v3.zip'), { 'dwmapi.dll': 'UE4SS-PROXY', 'ue4ss/UE4SS.dll': 'UE4SS', 'ue4ss/Mods/mods.txt': 'UnendlichAusdauer : 1' });
  const cheatZip = bildeZip(path.join(quellen, 'Unendlich Ausdauer.zip'), { 'UnendlichAusdauer/Scripts/main.lua': 'print("v1")', 'UnendlichAusdauer/enabled.txt': '' });
  const cheatZip2 = bildeZip(path.join(quellen, 'Unendlich Ausdauer v2.zip'), { 'UnendlichAusdauer/Scripts/main.lua': 'print("v2")' });
  const pakZip = bildeZip(path.join(quellen, 'Umhang.zip'), { 'Umhang-v1/Umhang_P.pak': 'PAK' });
  const trainer = path.join(quellen, 'Trainer.exe');
  fs.writeFileSync(trainer, 'MZ-FAKE-TRAINER');
  const boeseZip = path.join(quellen, 'boese.zip');
  {
    const z = new AdmZip();
    z.addFile('ok.txt', Buffer.from('ok'));
    z.writeZip(boeseZip);
    // Eintragsnamen nachträglich auf „../../boese.txt“ biegen (gleiche Länge wie „aaaaaa/boese.txt“ wäre nötig) –
    // einfacher: direkt im ZIP-Byte-Strom ersetzen.
    const buf = fs.readFileSync(boeseZip);
    fs.writeFileSync(boeseZip, Buffer.from(buf.toString('latin1').split('ok.txt').join('../x.t'), 'latin1'));
  }

  const datenAdmin = path.join(tmp, 'daten-admin');
  const datenNutzer = path.join(tmp, 'daten-nutzer');
  fs.mkdirSync(datenAdmin); fs.mkdirSync(datenNutzer);
  let admin = new Admin({ config, datenOrdner: datenAdmin, fetchFn });
  const PASS = 'Mein-langes-Passwort-123';

  console.log('\nAdmin:');
  await test('ungültiges Token wird abgelehnt', () => wirft(() => admin.einrichten({ token: 'falsch', passwort: PASS }), /ungültig/));
  await test('Token ohne Schreibrecht wird abgelehnt', () => wirft(() => admin.einrichten({ token: 'lese-token', passwort: PASS }), /keine Schreibrechte/));
  await test('zu kurzes Passwort wird abgelehnt', () => wirft(() => admin.einrichten({ token: 'gut-token', passwort: 'kurz' }), /10 Zeichen/));
  await test('einrichten mit gutem Token', async () => {
    const s = await admin.einrichten({ token: 'gut-token', passwort: PASS });
    assert.equal(s.angemeldet, true);
    const box = JSON.parse(fs.readFileSync(path.join(datenAdmin, 'admin.json'), 'utf8'));
    assert.ok(!JSON.stringify(box).includes('gut-token'), 'Token darf nicht im Klartext gespeichert sein');
    assert.equal(entschluessele(box, PASS), 'gut-token');
  });
  await test('neue Sitzung: falsches Passwort → abgelehnt, richtiges → angemeldet', async () => {
    admin = new Admin({ config, datenOrdner: datenAdmin, fetchFn });
    assert.equal(admin.status().angemeldet, false);
    await wirft(() => admin.veroeffentliche({}), /Nicht als Admin|Spiel/);
    await wirft(() => admin.anmelden('falsch-falsch'), /Falsches Passwort/);
    await admin.anmelden(PASS);
    assert.equal(admin.status().angemeldet, true);
  });
  await test('Cheat ohne „Nur Einzelspieler“ wird abgelehnt', () => wirft(() => admin.veroeffentliche({ spiel: 'hogwarts-legacy', name: 'X', version: '1.0.0', kategorie: 'cheat', dateien: [{ pfad: cheatZip }] }), /Einzelspieler/));
  await test('Loader hochladen (leeres Repo → Katalog wird angelegt)', async () => {
    const k = await admin.veroeffentliche({ spiel: 'hogwarts-legacy', spielName: 'Hogwarts Legacy', name: 'UE4SS', version: '3.0.1', kategorie: 'loader', beschreibung: 'Mod-Loader', dateien: [{ pfad: loaderZip, ziel: '@win64' }] });
    assert.equal(k.mods.length, 1);
    assert.equal(k.mods[0].id, 'hogwarts-legacy/ue4ss');
    const rel = [...mock.zustand.releases.values()][0];
    assert.equal(rel.make_latest, 'false', 'Mod-Releases dürfen nie „Latest“ werden');
  });
  await test('Cheat-Menü mit Abhängigkeit hochladen', async () => {
    const k = await admin.veroeffentliche({ spiel: 'hogwarts-legacy', name: 'Unendlich Ausdauer', version: '1.0.0', kategorie: 'cheat', nurEinzelspieler: true, beschreibung: 'Test', abhaengigkeiten: ['hogwarts-legacy/ue4ss'], dateien: [{ pfad: cheatZip, ziel: '@ue4ss-mods' }] });
    const m = k.mods.find((x) => x.id === 'hogwarts-legacy/unendlich-ausdauer');
    assert.ok(m && m.dateien[0].sha256.length === 64);
    assert.equal(m.dateien[0].name, 'Unendlich-Ausdauer.zip');
  });
  await test('gleiche Version nochmal → abgelehnt', () => wirft(() => admin.veroeffentliche({ spiel: 'hogwarts-legacy', name: 'Unendlich Ausdauer', version: '1.0.0', kategorie: 'cheat', nurEinzelspieler: true, dateien: [{ pfad: cheatZip }] }), /gibt es schon/));
  await test('Pak-Mod (oberen Ordner weglassen) + Trainer-EXE + böses ZIP hochladen', async () => {
    await admin.veroeffentliche({ spiel: 'hogwarts-legacy', name: 'Umhang', version: '1.0.0', kategorie: 'mod', dateien: [{ pfad: pakZip, ziel: '@paks', ersteEbeneUeberspringen: true }] });
    await admin.veroeffentliche({ spiel: 'hogwarts-legacy', name: 'Trainer', version: '1.0.0', kategorie: 'cheat', nurEinzelspieler: true, dateien: [{ pfad: trainer, ausfuehren: 'starter' }] });
    const k = await admin.veroeffentliche({ spiel: 'hogwarts-legacy', name: 'Boese', version: '1.0.0', kategorie: 'mod', dateien: [{ pfad: boeseZip }] });
    assert.equal(k.mods.length, 5);
  });
  await test('Spiel-Profil hinzufügen + böser Zielpfad abgelehnt', async () => {
    await wirft(() => admin.speichereSpiel({ name: 'Test', ziele: { x: '../../Windows' } }), /relativer Pfad/);
    const k = await admin.speichereSpiel({ name: 'Bellwright', steam: '1812450', ordner: 'Bellwright', ziele: { win64: 'Bellwright/Binaries/Win64' } });
    assert.equal(k.spiele.find((s) => s.id === 'bellwright').ziele.win64, 'Bellwright/Binaries/Win64');
  });

  console.log('\nNutzer:');
  const katalog = new Katalog({ config, fetchFn, datenOrdner: datenNutzer });
  const installer = new Installer({ datenOrdner: datenNutzer, fetchFn, config });
  let spiele;
  let zuordnung;
  await test('Katalog über raw laden (ohne Token)', async () => {
    await katalog.laden();
    assert.equal(katalog.quelle, 'online');
    assert.equal(katalog.mods().length, 5);
    spiele = spieleZusammenfuehren(katalog.daten.spiele);
    assert.ok(spiele.find((s) => s.id === 'bellwright').eingebaut);
  });
  await test('VDF-Parser + Steam-Erkennung findet Hogwarts Legacy', async () => {
    assert.deepEqual(parseVdf('"a" { "b" "c" "d" { "e" "f\\"g" } }'), { a: { b: 'c', d: { e: 'f"g' } } });
    const inst = await erkenneInstallierte({ AWD_STEAM_PATH: steam });
    zuordnung = ordneZu(spiele, inst);
    assert.equal(path.resolve(zuordnung['hogwarts-legacy'].pfad), path.resolve(spielOrdner));
  });
  const pfadFuer = (id) => installer.z.spielPfade[id] || (zuordnung[id] && zuordnung[id].pfad);
  await test('Cheat installieren → Loader wird automatisch zuerst installiert, Original gesichert', async () => {
    const r = await installer.installiere({ katalog, spiele, modId: 'hogwarts-legacy/unendlich-ausdauer', pfadFuer });
    assert.deepEqual(r.installiert, ['hogwarts-legacy/ue4ss', 'hogwarts-legacy/unendlich-ausdauer']);
    const w64 = path.join(spielOrdner, 'Phoenix', 'Binaries', 'Win64');
    assert.equal(fs.readFileSync(path.join(w64, 'dwmapi.dll'), 'utf8'), 'UE4SS-PROXY');
    assert.equal(fs.readFileSync(path.join(w64, 'ue4ss', 'Mods', 'UnendlichAusdauer', 'Scripts', 'main.lua'), 'utf8'), 'print("v1")');
  });
  await test('Pak-Mod: oberer Ordner wird weggelassen', async () => {
    await installer.installiere({ katalog, spiele, modId: 'hogwarts-legacy/umhang', pfadFuer });
    assert.ok(fs.existsSync(path.join(spielOrdner, 'Phoenix', 'Content', 'Paks', '~mods', 'Umhang_P.pak')));
  });
  await test('Trainer-EXE landet im Werkzeug-Ordner der App, nicht im Spiel', async () => {
    await installer.installiere({ katalog, spiele, modId: 'hogwarts-legacy/trainer', pfadFuer });
    const e = installer.installierte()['hogwarts-legacy/trainer'];
    assert.ok(e.starter[0].startsWith(path.join(datenNutzer, 'werkzeuge')));
    assert.ok(fs.existsSync(e.starter[0]));
  });
  await test('ZIP mit „../“-Pfad wird blockiert, nichts geschrieben', async () => {
    await wirft(() => installer.installiere({ katalog, spiele, modId: 'hogwarts-legacy/boese', pfadFuer }), /verlässt den Zielordner/);
    assert.ok(!fs.existsSync(path.join(spielOrdner, '..', 'x.t')));
    assert.ok(!installer.installierte()['hogwarts-legacy/boese']);
    assert.throws(() => sichererPfad('/a/b', '../c'));
    assert.throws(() => sichererPfad('/a/b', 'C:\\Windows'));
  });
  await test('Manipulierte Datei (falsche Prüfsumme) wird verworfen', async () => {
    const m = katalog.mod('hogwarts-legacy/umhang');
    const echt = m.dateien[0].sha256;
    m.dateien[0].sha256 = 'f'.repeat(64);
    fs.rmSync(path.join(datenNutzer, 'downloads'), { recursive: true, force: true });
    await wirft(() => installer.installiere({ katalog, spiele, modId: 'hogwarts-legacy/umhang', pfadFuer }), /Prüfsumme/);
    m.dateien[0].sha256 = echt;
    await installer.installiere({ katalog, spiele, modId: 'hogwarts-legacy/umhang', pfadFuer });
  });
  await test('Loader kann nicht entfernt werden, solange der Cheat ihn braucht', () => wirft(() => installer.deinstalliere({ modId: 'hogwarts-legacy/ue4ss' }), /gebraucht/));
  await test('Update: Admin lädt v1.0.1 hoch → Nutzer sieht Update → installiert', async () => {
    await admin.veroeffentliche({ spiel: 'hogwarts-legacy', modId: 'hogwarts-legacy/unendlich-ausdauer', name: 'Unendlich Ausdauer', version: '1.0.1', kategorie: 'cheat', nurEinzelspieler: true, abhaengigkeiten: ['hogwarts-legacy/ue4ss'], dateien: [{ pfad: cheatZip2, ziel: '@ue4ss-mods' }] });
    await katalog.laden();
    assert.deepEqual(installer.updates(katalog).map((u) => u.neu), ['1.0.1']);
    const r = await installer.installiere({ katalog, spiele, modId: 'hogwarts-legacy/unendlich-ausdauer', pfadFuer });
    assert.deepEqual(r.installiert, ['hogwarts-legacy/unendlich-ausdauer'], 'Loader ist aktuell und wird nicht neu installiert');
    const mods = path.join(spielOrdner, 'Phoenix', 'Binaries', 'Win64', 'ue4ss', 'Mods', 'UnendlichAusdauer');
    assert.equal(fs.readFileSync(path.join(mods, 'Scripts', 'main.lua'), 'utf8'), 'print("v2")');
    assert.ok(!fs.existsSync(path.join(mods, 'enabled.txt')), 'alte Datei aus v1 muss weg sein');
    assert.equal(installer.updates(katalog).length, 0);
  });
  await test('Konflikt: zweite Mod mit gleichen Dateien wird abgelehnt', async () => {
    await admin.veroeffentliche({ spiel: 'hogwarts-legacy', name: 'Umhang Kopie', version: '1.0.0', kategorie: 'mod', dateien: [{ pfad: pakZip, ziel: '@paks', ersteEbeneUeberspringen: true }] });
    await katalog.laden();
    await wirft(() => installer.installiere({ katalog, spiele, modId: 'hogwarts-legacy/umhang-kopie', pfadFuer }), /überschreiben/);
  });
  await test('Alles deinstallieren → Spielordner ist wieder exakt wie vorher', async () => {
    for (const id of ['hogwarts-legacy/unendlich-ausdauer', 'hogwarts-legacy/ue4ss', 'hogwarts-legacy/umhang', 'hogwarts-legacy/trainer']) await installer.deinstalliere({ modId: id });
    assert.deepEqual(schnappschuss(spielOrdner), original);
    assert.equal(Object.keys(installer.installierte()).length, 0);
  });

  console.log('\nAdmin-Verwaltung:');
  await test('Verstecken blendet für Nutzer aus', async () => {
    await admin.setzeVersteckt('hogwarts-legacy/boese', true);
    await katalog.laden();
    assert.ok(!katalog.mods().some((m) => m.id === 'hogwarts-legacy/boese'));
    assert.ok(katalog.mods({ mitVersteckten: true }).some((m) => m.id === 'hogwarts-legacy/boese'));
  });
  await test('Löschen: Loader mit Abhängigen geht nicht, Mod mit Release schon', async () => {
    await wirft(() => admin.loesche('hogwarts-legacy/ue4ss'), /gebraucht/);
    const vorher = mock.zustand.releases.size;
    const k = await admin.loesche('hogwarts-legacy/boese');
    assert.ok(!k.mods.some((m) => m.id === 'hogwarts-legacy/boese'));
    assert.equal(mock.zustand.releases.size, vorher - 1);
  });
  await test('Lese-Token kann nicht schreiben, auch nicht direkt', async () => {
    const fremd = new Admin({ config, datenOrdner: path.join(tmp, 'fremd'), fetchFn });
    fremd.token = 'lese-token';
    await wirft(() => fremd.setzeVersteckt('hogwarts-legacy/ue4ss', true), /HTTP 403/);
  });

  await mock.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${ok} Tests bestanden.`);
})().catch(async (e) => { console.error(e && e.message); process.exitCode = 1; process.exit(1); });
