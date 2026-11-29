'use strict';
// Spiele: eingebaute Profile + automatische Erkennung installierter Spiele (Steam, Epic, GOG).
// Ein Spiel-Profil sagt der App, wie das Spiel heißt, woran man es erkennt und wohin Mods gehören.
// Weitere Spiele kommen über den Katalog dazu (Admin → „Spiel hinzufügen“), ohne neue App-Version.
//
// „ziele“: benannte Unterordner im Spielordner. Eine Mod-Datei mit ziel „@paks“ landet z. B. in
// <Spielordner>/Phoenix/Content/Paks/~mods. „@spiel“ = Spielordner selbst, „@werkzeuge“ = eigener
// Ordner der App (für Trainer/Cheat-Menü-EXEs, die neben dem Spiel laufen und nicht hineingehören).

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const EINGEBAUTE_SPIELE = [
  {
    id: 'hogwarts-legacy', name: 'Hogwarts Legacy', steam: 990080, ordner: ['Hogwarts Legacy'],
    epicNamen: ['Hogwarts Legacy'], exe: 'HogwartsLegacy.exe', engine: 'Unreal Engine 4',
    ziele: { win64: 'Phoenix/Binaries/Win64', 'ue4ss-mods': 'Phoenix/Binaries/Win64/ue4ss/Mods', paks: 'Phoenix/Content/Paks/~mods' },
  },
  {
    id: 'bannerlord', name: 'Mount & Blade II: Bannerlord', steam: 261550, ordner: ['Mount & Blade II Bannerlord'],
    epicNamen: ['Mount & Blade II: Bannerlord'], gogNamen: ['Mount & Blade II: Bannerlord'],
    exe: 'bin/Win64_Shipping_Client/Bannerlord.exe', engine: 'eigene Engine',
    ziele: { module: 'Modules' }, hinweis: 'Cheats nur in der Kampagne – nie im Mehrspieler.',
  },
  {
    id: 'bellwright', name: 'Bellwright', steam: 1812450, ordner: ['Bellwright'], engine: 'Unreal Engine 5',
    ziele: {}, hinweis: 'Hat einen Koop-Modus: Cheats nur alleine verwenden.',
  },
  {
    id: 'skyrim-se', name: 'The Elder Scrolls V: Skyrim Special Edition', steam: 489830, ordner: ['Skyrim Special Edition'],
    gogNamen: ['The Elder Scrolls V: Skyrim Anniversary Edition'], exe: 'SkyrimSE.exe', engine: 'Creation Engine',
    ziele: { data: 'Data', skse: 'Data/SKSE/Plugins' },
  },
  {
    id: 'fallout-4', name: 'Fallout 4', steam: 377160, ordner: ['Fallout 4'], gogNamen: ['Fallout 4 GOTY'],
    exe: 'Fallout4.exe', engine: 'Creation Engine', ziele: { data: 'Data', f4se: 'Data/F4SE/Plugins' },
  },
  {
    id: 'starfield', name: 'Starfield', steam: 1716740, ordner: ['Starfield'], exe: 'Starfield.exe',
    engine: 'Creation Engine 2', ziele: { data: 'Data' },
  },
  {
    id: 'cyberpunk-2077', name: 'Cyberpunk 2077', steam: 1091500, ordner: ['Cyberpunk 2077'],
    epicNamen: ['Cyberpunk 2077'], gogNamen: ['Cyberpunk 2077'], exe: 'bin/x64/Cyberpunk2077.exe', engine: 'REDengine 4',
    ziele: { archive: 'archive/pc/mod', 'cet-mods': 'bin/x64/plugins/cyber_engine_tweaks/mods', red4ext: 'red4ext/plugins' },
  },
  {
    id: 'witcher-3', name: 'The Witcher 3: Wild Hunt', steam: 292030, ordner: ['The Witcher 3'],
    gogNamen: ['The Witcher 3: Wild Hunt - Game of the Year Edition', 'The Witcher 3: Wild Hunt'],
    exe: 'bin/x64/witcher3.exe', engine: 'REDengine 3', ziele: { mods: 'mods', dlc: 'dlc' },
  },
  {
    id: 'baldurs-gate-3', name: "Baldur's Gate 3", steam: 1086940, ordner: ['Baldurs Gate 3'], gogNamen: ["Baldur's Gate 3"],
    exe: 'bin/bg3.exe', engine: 'Divinity Engine 4', ziele: { bin: 'bin' },
    hinweis: 'Mod-Pakete (.pak) gehören in %LOCALAPPDATA%\\Larian Studios – dafür lieber den Mod-Manager im Spiel nutzen.',
  },
  {
    id: 'stardew-valley', name: 'Stardew Valley', steam: 413150, ordner: ['Stardew Valley'], gogNamen: ['Stardew Valley'],
    exe: 'Stardew Valley.exe', engine: 'MonoGame', ziele: { mods: 'Mods' }, hinweis: 'Die meisten Mods brauchen SMAPI.',
  },
  {
    id: 'subnautica', name: 'Subnautica', steam: 264710, ordner: ['Subnautica'], epicNamen: ['Subnautica'],
    exe: 'Subnautica.exe', engine: 'Unity', ziele: { plugins: 'BepInEx/plugins' },
  },
  {
    id: 'kcd', name: 'Kingdom Come: Deliverance', steam: 379430, ordner: ['KingdomComeDeliverance'],
    gogNamen: ['Kingdom Come: Deliverance'], exe: 'Bin/Win64/KingdomCome.exe', engine: 'CryEngine', ziele: { mods: 'Mods' },
  },
];

// Spiele aus dem Katalog überschreiben/ergänzen die eingebauten (gleiche id = Katalog gewinnt).
function spieleZusammenfuehren(katalogSpiele) {
  const map = new Map(EINGEBAUTE_SPIELE.map((s) => [s.id, { ...s, eingebaut: true }]));
  for (const s of katalogSpiele || []) {
    if (!s || !s.id || !s.name) continue;
    map.set(s.id, { ...(map.get(s.id) || {}), ...s, eingebaut: map.has(s.id) });
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

// ---------- Mini-Parser für Valves VDF/ACF-Format (libraryfolders.vdf, appmanifest_*.acf) ----------
function parseVdf(text) {
  let i = 0;
  const n = text.length;
  function ws() {
    while (i < n) {
      if (/\s/.test(text[i])) { i++; continue; }
      if (text[i] === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; continue; }
      break;
    }
  }
  function str() {
    if (text[i] !== '"') {
      const s = i; while (i < n && !/[\s{}"]/.test(text[i])) i++; return text.slice(s, i);
    }
    i++; let out = '';
    while (i < n && text[i] !== '"') {
      if (text[i] === '\\' && i + 1 < n) { const c = text[i + 1]; out += c === 'n' ? '\n' : c === 't' ? '\t' : c; i += 2; continue; }
      out += text[i++];
    }
    i++; return out;
  }
  function obj() {
    const o = {};
    for (;;) {
      ws();
      if (i >= n) return o;
      if (text[i] === '}') { i++; return o; }
      const k = str(); ws();
      if (text[i] === '{') { i++; o[k] = obj(); } else { o[k] = str(); }
    }
  }
  return obj();
}

function regQuery(args) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve('');
    execFile('reg', ['query', ...args], { windowsHide: true, timeout: 8000 }, (err, stdout) => resolve(err ? '' : String(stdout)));
  });
}

async function regWert(key, name) {
  const out = await regQuery([key, '/v', name]);
  const m = out.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith(name + ' '));
  if (!m) return null;
  const teile = m.split(/\s{2,}|\t/);
  return teile.length >= 3 ? teile.slice(2).join(' ').trim() : null;
}

function existiert(p) { try { return fs.existsSync(p); } catch { return false; } }

// ---------- Steam ----------
async function steamHauptpfade(env) {
  const kandidaten = [];
  if (env.AWD_STEAM_PATH) kandidaten.push(env.AWD_STEAM_PATH);
  if (process.platform === 'win32') {
    const r = (await regWert('HKCU\\Software\\Valve\\Steam', 'SteamPath')) || (await regWert('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'));
    if (r) kandidaten.push(r);
    kandidaten.push('C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam');
  } else if (!env.AWD_STEAM_PATH) {
    const h = os.homedir();
    kandidaten.push(path.join(h, '.steam/steam'), path.join(h, '.local/share/Steam'), path.join(h, '.var/app/com.valvesoftware.Steam/.local/share/Steam'));
  }
  return [...new Set(kandidaten.map((p) => path.normalize(p)))].filter((p) => existiert(path.join(p, 'steamapps')));
}

async function erkenneSteam(env) {
  const gefunden = [];
  const bibliotheken = new Set();
  for (const haupt of await steamHauptpfade(env)) {
    bibliotheken.add(path.normalize(haupt));
    try {
      const vdf = parseVdf(fs.readFileSync(path.join(haupt, 'steamapps', 'libraryfolders.vdf'), 'utf8'));
      const lf = vdf.libraryfolders || vdf.LibraryFolders || {};
      for (const v of Object.values(lf)) {
        const p = typeof v === 'string' ? v : v && v.path;
        if (p && existiert(path.join(p, 'steamapps'))) bibliotheken.add(path.normalize(p));
      }
    } catch { /* keine libraryfolders.vdf */ }
  }
  for (const lib of bibliotheken) {
    const apps = path.join(lib, 'steamapps');
    let dateien = [];
    try { dateien = fs.readdirSync(apps).filter((f) => /^appmanifest_\d+\.acf$/i.test(f)); } catch { continue; }
    for (const f of dateien) {
      try {
        const st = parseVdf(fs.readFileSync(path.join(apps, f), 'utf8')).AppState || {};
        const pfad = path.join(apps, 'common', st.installdir || '');
        if (st.installdir && existiert(pfad)) gefunden.push({ quelle: 'Steam', appid: Number(st.appid), name: st.name || st.installdir, ordner: st.installdir, pfad });
      } catch { /* kaputtes Manifest */ }
    }
  }
  return gefunden;
}

// ---------- Epic ----------
async function erkenneEpic(env) {
  const dir = env.AWD_EPIC_MANIFESTS || (process.platform === 'win32'
    ? path.join(env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests') : null);
  if (!dir || !existiert(dir)) return [];
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.toLowerCase().endsWith('.item'))) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (j.InstallLocation && existiert(j.InstallLocation)) out.push({ quelle: 'Epic', name: j.DisplayName, epicApp: j.AppName, ordner: path.basename(j.InstallLocation), pfad: j.InstallLocation });
    } catch { /* ignorieren */ }
  }
  return out;
}

// ---------- GOG ----------
async function erkenneGog() {
  const out = [];
  const text = await regQuery(['HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games', '/s']);
  let akt = null;
  for (const zeile of text.split(/\r?\n/)) {
    if (/^HKEY_/i.test(zeile.trim())) { if (akt && akt.pfad) out.push(akt); akt = { quelle: 'GOG' }; continue; }
    const m = zeile.trim().match(/^(\S+)\s+REG_\w+\s+(.*)$/);
    if (!m || !akt) continue;
    if (m[1] === 'gameName') akt.name = m[2].trim();
    if (m[1] === 'path') { akt.pfad = m[2].trim(); akt.ordner = path.basename(akt.pfad); }
  }
  if (akt && akt.pfad) out.push(akt);
  return out.filter((g) => existiert(g.pfad));
}

async function erkenneInstallierte(env = process.env) {
  const [s, e, g] = await Promise.all([erkenneSteam(env), erkenneEpic(env), erkenneGog(env)]);
  return [...s, ...e, ...g];
}

const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Ordnet erkannte Installationen den Spiel-Profilen zu.
function ordneZu(spiele, installiert) {
  const ergebnis = {};
  for (const sp of spiele) {
    const treffer = installiert.find((g) =>
      (g.quelle === 'Steam' && sp.steam && Number(sp.steam) === g.appid)
      || (g.quelle === 'Epic' && (sp.epicNamen || [sp.name]).some((n) => norm(n) === norm(g.name)))
      || (g.quelle === 'GOG' && (sp.gogNamen || [sp.name]).some((n) => norm(n) === norm(g.name)))
      || (sp.ordner || []).some((o) => norm(o) === norm(g.ordner)));
    if (treffer) ergebnis[sp.id] = { pfad: treffer.pfad, quelle: treffer.quelle, appid: treffer.appid };
  }
  return ergebnis;
}

// Löst ein Mod-Ziel („@paks“, „@spiel“, „Data/Textures“ …) zu einem relativen Pfad im Spielordner auf.
function zielAufloesen(spiel, ziel) {
  const z = String(ziel || '@spiel').trim();
  if (z === '' || z === '@spiel') return { art: 'spiel', rel: '' };
  if (z === '@werkzeuge') return { art: 'werkzeuge', rel: '' };
  if (z.startsWith('@')) {
    const name = z.slice(1);
    const rel = spiel && spiel.ziele ? spiel.ziele[name] : undefined;
    if (rel === undefined) throw new Error(`Unbekanntes Ziel „${z}“ für ${spiel ? spiel.name : 'dieses Spiel'}`);
    return { art: 'spiel', rel };
  }
  return { art: 'spiel', rel: z.replace(/\\/g, '/').replace(/^\/+/, '') };
}

module.exports = { EINGEBAUTE_SPIELE, spieleZusammenfuehren, parseVdf, erkenneInstallierte, ordneZu, zielAufloesen };
