'use strict';
// Zentrale Einstellungen von AIs Wet Dream.
// Der Mod-Katalog und alle Mod-Dateien liegen in EINEM öffentlichen GitHub-Repo (MOD_REPO).
// Lesen darf jeder (ohne Konto), schreiben nur, wer in diesem Repo Schreibrechte hat – also du.
// Die App selbst enthält KEIN Passwort und KEINEN Schlüssel: der Admin-Zugang funktioniert nur
// mit deinem GitHub-Token, das verschlüsselt auf deinem PC liegt (siehe src/admin.js).

const APP_NAME = 'AIs Wet Dream';
const KATALOG_FORMAT = 1;

// Hier liegt der Katalog (katalog.json im Zweig main) und die Mods (als Releases).
const STANDARD = {
  owner: 'GermanClaude',
  repo: 'AIs-Wet-Dream-Mods',
  branch: 'main',
  api: 'https://api.github.com',
  uploads: 'https://uploads.github.com',
  raw: 'https://raw.githubusercontent.com',
};

// Downloads nur von diesen Rechnern (zusätzlich prüft die App jede Datei per SHA-256).
const ERLAUBTE_DOWNLOAD_HOSTS = [
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'raw.githubusercontent.com',
];

// Zum Testen (nur in der nicht gepackten Entwickler-Fassung) lassen sich die Adressen über
// Umgebungsvariablen umbiegen, z. B. auf den Test-Server in test/mock-github.js.
function ladeConfig({ istGepackt = false, env = process.env } = {}) {
  const c = { ...STANDARD, entwicklung: false, downloadHosts: [...ERLAUBTE_DOWNLOAD_HOSTS] };
  if (!istGepackt) {
    const map = { AWD_OWNER: 'owner', AWD_REPO: 'repo', AWD_BRANCH: 'branch', AWD_API: 'api', AWD_UPLOADS: 'uploads', AWD_RAW: 'raw' };
    for (const [k, feld] of Object.entries(map)) {
      if (env[k]) { c[feld] = env[k].replace(/\/+$/, ''); c.entwicklung = true; }
    }
    if (env.AWD_DOWNLOAD_HOSTS) c.downloadHosts.push(...env.AWD_DOWNLOAD_HOSTS.split(',').map((s) => s.trim()).filter(Boolean));
  }
  c.katalogUrl = `${c.raw}/${c.owner}/${c.repo}/${c.branch}/katalog.json`;
  c.repoUrl = `https://github.com/${c.owner}/${c.repo}`;
  return c;
}

module.exports = { APP_NAME, KATALOG_FORMAT, ladeConfig };
