'use strict';
/* global awd */
// Oberfläche von AIs Wet Dream. Kein Framework – nur kleine Helfer. Texte immer per textContent (kein HTML-Einschleusen).

let S = null; // Zustand vom Hauptprozess
const ui = { ansicht: 'entdecken', spielId: null, kategorie: 'alle', suche: '', spielSuche: '', adminTab: 'upload' };
const F = neuesFormular(); // Upload-Formular (bleibt beim Neuzeichnen erhalten)
const G = neuesSpielFormular();

// ---------- Helfer ----------
function h(tag, attrs, ...kinder) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kinder.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const $ = (id) => document.getElementById(id);
const leeren = (el) => { while (el.firstChild) el.firstChild.remove(); return el; };

function farbe(text) {
  let x = 0;
  for (const c of String(text)) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  const a = x % 360;
  return `linear-gradient(135deg, hsl(${a} 65% 45%), hsl(${(a + 50) % 360} 70% 30%))`;
}
function kuerzel(name) {
  const w = String(name).replace(/[^A-Za-z0-9ÄÖÜäöü ]/g, ' ').split(/\s+/).filter(Boolean);
  return ((w[0] || '?')[0] + (w[1] ? w[1][0] : (w[0] || '')[1] || '')).toUpperCase();
}
function groesse(b) {
  const n = Number(b) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}
function datum(iso) { try { return new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }); } catch { return ''; } }
function vergleiche(a, b) {
  const pa = String(a).split(/[-+]/)[0].split('.').map(Number); const pb = String(b).split(/[-+]/)[0].split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}
function naechsteVersion(v) { const t = String(v || '1.0.0').split(/[-+]/)[0].split('.').map((x) => parseInt(x, 10) || 0); while (t.length < 3) t.push(0); t[t.length - 1]++; return t.join('.'); }
function slug(t) { return String(t || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60); }

function toast(text, art = '') {
  const t = h('div', { class: `toast ${art}` }, text);
  $('toasts').append(t);
  setTimeout(() => t.remove(), art === 'schlecht' ? 9000 : 4500);
}

async function ruf(promise, { still = false } = {}) {
  const r = await promise;
  if (!r || !r.ok) { if (!still) toast((r && r.fehler) || 'Unbekannter Fehler', 'schlecht'); throw new Error((r && r.fehler) || 'Fehler'); }
  return r.daten;
}

function setzeZustand(z) { if (z) S = z; zeichne(); }

const spielVon = (id) => S.spiele.find((s) => s.id === id);
const katName = (k) => (S.kategorien && S.kategorien[k]) || k;

// ---------- Dialog ----------
function dialog(inhalt, { breit = false } = {}) {
  const d = leeren($('dialog'));
  d.style.width = breit ? 'min(900px, 100%)' : '';
  d.append(...[].concat(inhalt));
  $('schleier').hidden = false;
}
function schliesseDialog() { $('schleier').hidden = true; leeren($('dialog')); }
$('schleier').addEventListener('mousedown', (e) => { if (e.target === $('schleier')) schliesseDialog(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('schleier').hidden) schliesseDialog(); });

function frage(titel, text, { ja = 'OK', nein = 'Abbrechen', gefahr = false, extra = null } = {}) {
  return new Promise((resolve) => {
    const fertig = (w) => { schliesseDialog(); resolve(w); };
    dialog([
      h('div', { class: 'dkopf' }, h('h2', {}, titel)),
      h('div', { class: 'dinhalt' },
        h('p', { class: 'besch' }, text),
        extra,
        h('div', { class: 'knopfreihe' },
          h('button', { class: 'knopf', onclick: () => fertig(false) }, nein),
          h('button', { class: `knopf ${gefahr ? 'gefahr' : 'haupt-k'}`, onclick: () => fertig(true) }, ja))),
    ]);
  });
}

// ---------- Fortschritt ----------
awd.beiFortschritt((f) => {
  const box = $('fortschritt');
  if (!f) { box.hidden = true; return; }
  box.hidden = false;
  const balken = $('fbalken');
  const texte = { download: 'Lade herunter', installieren: 'Installiere', pruefsummen: 'Berechne Prüfsummen', release: 'Lege Release auf GitHub an', upload: 'Lade hoch', katalog: 'Aktualisiere den Katalog' };
  let t = texte[f.schritt] || f.schritt;
  if (f.datei) t += ` – ${f.datei}${f.von > 1 ? ` (${f.nr}/${f.von})` : ''}`;
  if (f.gesamt) { t += ` · ${groesse(f.geladen)} / ${groesse(f.gesamt)}`; balken.classList.remove('unbestimmt'); balken.style.width = `${Math.min(100, (f.geladen / f.gesamt) * 100).toFixed(1)}%`; } else balken.classList.add('unbestimmt');
  $('ftext').textContent = t;
});

// ---------- Seitenleiste ----------
document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => { ui.ansicht = b.dataset.ansicht; ui.spielId = null; zeichne(); }));
$('btnErkennen').addEventListener('click', async () => { setzeZustand(await ruf(awd.spieleErkennen())); toast('Spiele neu gesucht.'); });
$('spielSuche').addEventListener('input', (e) => { ui.spielSuche = e.target.value; zeichneSeite(); });

function modsFuer(spielId) { return S.mods.filter((m) => m.spiel === spielId); }

function zeichneSeite() {
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('aktiv', !ui.spielId && b.dataset.ansicht === ui.ansicht));
  const n = Object.keys(S.installiert).length;
  $('zahlInstalliert').textContent = n ? (S.updates.length ? `${n} · ${S.updates.length}↑` : n) : '';
  const am = $('adminMarke'); am.textContent = S.admin.angemeldet ? 'an' : ''; am.className = S.admin.angemeldet ? 'an' : '';
  $('appVersion').textContent = `Mod-Manager · v${S.app.version}`;

  const liste = leeren($('spieleListe'));
  const q = ui.spielSuche.trim().toLowerCase();
  const sp = S.spiele
    .filter((s) => !q || s.name.toLowerCase().includes(q))
    .map((s) => ({ s, mods: modsFuer(s.id).length }))
    .sort((a, b) => (!!b.s.pfad - !!a.s.pfad) || (b.mods - a.mods) || a.s.name.localeCompare(b.s.name, 'de'));
  for (const { s, mods } of sp) {
    liste.append(h('button', { class: `spiel ${ui.spielId === s.id ? 'aktiv' : ''}`, title: s.pfad || 'Nicht gefunden', onclick: () => { ui.spielId = s.id; ui.ansicht = 'spiel'; ui.kategorie = 'alle'; zeichne(); } },
      h('span', { class: 'kachel', style: { background: farbe(s.name) } }, kuerzel(s.name)),
      h('span', { class: 'n' }, s.name, h('small', {}, `${mods} ${mods === 1 ? 'Mod' : 'Mods'}${s.pfad ? ` · ${s.quelle || 'gefunden'}` : ''}`)),
      h('span', { class: `punkt ${s.pfad ? 'an' : ''}` })));
  }

  const f = leeren($('fuss'));
  const k = S.katalog;
  f.append(
    h('div', {}, k.quelle === 'online' ? `Katalog online · ${datum(k.aktualisiert)}` : k.quelle === 'cache' ? 'Katalog: gespeicherte Fassung' : 'Kein Katalog'),
    h('div', {}, h('a', { onclick: async () => { setzeZustand(await ruf(awd.katalogLaden())); toast('Katalog neu geladen.'); } }, 'Neu laden'), ' · ', h('a', { onclick: () => awd.linkOeffnen(S.app.repoUrl) }, S.app.repo)),
    S.app.entwicklung ? h('div', { style: { color: 'var(--warn)' } }, 'Entwicklermodus (Test-Server)') : '',
  );
}

// ---------- Mod-Karten ----------
function modStatus(m) {
  const e = S.installiert[m.id];
  if (!e) return { art: 'neu' };
  if (vergleiche(m.version, e.version) > 0) return { art: 'update', alt: e.version };
  return { art: 'aktuell' };
}

function modBild(m, { gross = false } = {}) {
  const sp = spielVon(m.spiel);
  const b = h('div', { class: 'bild', style: { background: farbe((sp ? sp.name : m.spiel) + m.name) } });
  if (m.bild) b.append(h('img', { src: m.bild, alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }));
  else b.append(h('span', { class: 'gross', style: gross ? { fontSize: '44px' } : {} }, kuerzel(m.name)));
  b.append(h('span', { class: `marke ${m.kategorie}` }, katName(m.kategorie)));
  if (m.versteckt) b.append(h('span', { class: 'ecke marke versteckt' }, 'versteckt'));
  else if (m.nurEinzelspieler) b.append(h('span', { class: 'ecke marke warn' }, 'Nur Einzelspieler'));
  return b;
}

function installKnopf(m, { breit = false } = {}) {
  const st = modStatus(m);
  if (st.art === 'aktuell') return h('button', { class: `knopf gut ${breit ? 'breit' : ''}`, onclick: (e) => { e.stopPropagation(); zeigeMod(m); } }, '✓ Installiert');
  if (st.art === 'update') return h('button', { class: `knopf haupt-k ${breit ? 'breit' : ''}`, onclick: (e) => { e.stopPropagation(); installiere(m); } }, `Update ${st.alt} → ${m.version}`);
  return h('button', { class: `knopf haupt-k ${breit ? 'breit' : ''}`, onclick: (e) => { e.stopPropagation(); installiere(m); } }, 'Installieren');
}

function karte(m) {
  const sp = spielVon(m.spiel);
  return h('div', { class: 'karte', onclick: () => zeigeMod(m) },
    modBild(m),
    h('div', { class: 'text' },
      h('h3', {}, m.name),
      h('div', { class: 'meta' }, `${sp ? sp.name : m.spiel} · v${m.version} · ${groesse((m.dateien || []).reduce((a, d) => a + (d.groesse || 0), 0))}`),
      h('div', { class: 'besch' }, m.beschreibung || 'Keine Beschreibung.'),
      h('div', { class: 'unten' }, installKnopf(m, { breit: true }))));
}

function chips(mods) {
  const zahl = {};
  for (const m of mods) zahl[m.kategorie] = (zahl[m.kategorie] || 0) + 1;
  return h('div', { class: 'chips' },
    h('button', { class: `chip ${ui.kategorie === 'alle' ? 'aktiv' : ''}`, onclick: () => { ui.kategorie = 'alle'; zeichne(); } }, `Alle (${mods.length})`),
    Object.keys(S.kategorien).filter((k) => zahl[k]).map((k) => h('button', { class: `chip ${ui.kategorie === k ? 'aktiv' : ''}`, onclick: () => { ui.kategorie = k; zeichne(); } }, `${katName(k)} (${zahl[k]})`)));
}

function filtere(mods) {
  const q = ui.suche.trim().toLowerCase();
  return mods
    .filter((m) => ui.kategorie === 'alle' || m.kategorie === ui.kategorie)
    .filter((m) => !q || `${m.name} ${m.beschreibung} ${(spielVon(m.spiel) || {}).name}`.toLowerCase().includes(q))
    .sort((a, b) => String(b.veroeffentlicht).localeCompare(String(a.veroeffentlicht)));
}

function suchfeld() {
  const s = h('input', { class: 'suche', placeholder: 'Mods durchsuchen …', value: ui.suche });
  s.addEventListener('input', () => { ui.suche = s.value; const r = $('raster'); if (r) { const neu = rasterInhalt(ui.ansicht === 'spiel' ? modsFuer(ui.spielId) : S.mods); r.replaceWith(neu); } });
  return s;
}

function rasterInhalt(mods) {
  const liste = filtere(mods);
  if (!liste.length) {
    return h('div', { class: 'leer', id: 'raster' }, h('b', {}, S.mods.length ? 'Nichts gefunden' : 'Noch keine Mods im Katalog'),
      S.mods.length ? 'Andere Suche oder Kategorie probieren.' : (S.admin.eingerichtet ? 'Im Admin-Bereich kannst du die erste Mod hochladen.' : 'Sobald der Admin Mods hochlädt, erscheinen sie hier.'));
  }
  return h('div', { class: 'raster', id: 'raster' }, liste.map(karte));
}

// ---------- Ansichten ----------
function ansichtEntdecken() {
  return [
    h('div', { class: 'kopf' },
      h('div', {}, h('h1', {}, 'Entdecken'), h('p', {}, 'Mods, Cheat-Menüs (nur Einzelspieler) und Mehrspieler-Erweiterungen – mit einem Klick installiert.')),
      h('div', { class: 'rechts' }, suchfeld())),
    chips(S.mods),
    rasterInhalt(S.mods),
  ];
}

function ansichtSpiel() {
  const s = spielVon(ui.spielId);
  if (!s) { ui.ansicht = 'entdecken'; return ansichtEntdecken(); }
  const mods = modsFuer(s.id);
  return [
    h('div', { class: 'spielKopf' },
      h('div', { class: 'kachel', style: { background: farbe(s.name) } }, kuerzel(s.name)),
      h('div', { class: 'info' },
        h('h1', {}, s.name),
        s.pfad ? h('div', { class: 'pfad' }, `${s.quelle === 'manuell' ? 'Von dir gewählt' : `Gefunden über ${s.quelle}`}: ${s.pfad}`) : h('div', { class: 'hinweis' }, 'Nicht gefunden – wenn du das Spiel hast, wähle bitte den Spielordner.'),
        s.hinweis ? h('div', { class: 'hinweis' }, `⚠ ${s.hinweis}`) : null),
      h('div', { class: 'aktionen' },
        s.pfad ? h('button', { class: 'knopf', onclick: async () => { try { await ruf(awd.spielStarten(s.id)); } catch { /* Meldung kam schon */ } } }, '▶ Spiel starten') : null,
        s.pfad ? h('button', { class: 'knopf', onclick: () => awd.ordnerOeffnen(s.id) }, 'Ordner öffnen') : null,
        h('button', { class: 'knopf', onclick: async () => setzeZustand(await ruf(awd.ordnerWaehlen(s.id))) }, s.pfad ? 'Anderen Ordner' : 'Spielordner wählen'),
        s.quelle === 'manuell' ? h('button', { class: 'knopf', onclick: async () => setzeZustand(await ruf(awd.ordnerZuruecksetzen(s.id))) }, 'Automatisch') : null)),
    h('div', { class: 'kopf' }, h('div', {}, h('h1', { style: { fontSize: '19px' } }, `Mods für ${s.name}`)), h('div', { class: 'rechts' }, suchfeld())),
    chips(mods),
    rasterInhalt(mods),
  ];
}

function ansichtInstalliert() {
  const eintraege = Object.entries(S.installiert);
  const kopf = h('div', { class: 'kopf' }, h('div', {}, h('h1', {}, 'Installiert'), h('p', {}, eintraege.length ? `${eintraege.length} Mods installiert${S.updates.length ? ` · ${S.updates.length} Updates verfügbar` : ''}` : 'Noch nichts installiert.')),
    S.updates.length ? h('div', { class: 'rechts' }, h('button', { class: 'knopf haupt-k', onclick: alleUpdates }, `Alle ${S.updates.length} Updates installieren`)) : null);
  if (!eintraege.length) return [kopf, h('div', { class: 'leer' }, h('b', {}, 'Leer hier'), 'Unter „Entdecken“ findest du Mods für deine Spiele.')];
  const zeilen = eintraege.sort((a, b) => a[1].name.localeCompare(b[1].name, 'de')).map(([id, e]) => {
    const m = S.mods.find((x) => x.id === id);
    const sp = spielVon(e.spiel);
    const upd = S.updates.find((u) => u.id === id);
    return h('tr', {},
      h('td', {}, h('b', {}, e.name), h('div', { class: 'pfad' }, `${e.dateien.length} Dateien · ${datum(e.zeit)}`)),
      h('td', {}, sp ? sp.name : e.spiel),
      h('td', {}, `v${e.version}`, upd ? h('span', { class: 'marke warn', style: { marginLeft: '8px' } }, `neu: ${upd.neu}`) : null, !m ? h('span', { class: 'marke versteckt', style: { marginLeft: '8px' } }, 'nicht mehr im Katalog') : null),
      h('td', { class: 'r' },
        ...(e.starter || []).map((p) => h('button', { class: 'knopf', style: { marginRight: '6px' }, onclick: () => starteExe(id, p) }, `▶ ${p.split(/[\\/]/).pop()}`)),
        upd && m ? h('button', { class: 'knopf haupt-k', style: { marginRight: '6px' }, onclick: () => installiere(m) }, 'Update') : null,
        h('button', { class: 'knopf gefahr', onclick: () => deinstalliere(id, e.name) }, 'Deinstallieren')));
  });
  return [kopf, h('table', { class: 'tabelle' }, h('thead', {}, h('tr', {}, h('th', {}, 'Mod'), h('th', {}, 'Spiel'), h('th', {}, 'Version'), h('th', {}, ''))), h('tbody', {}, zeilen))];
}

// ---------- Mod-Details ----------
function zeigeMod(m) {
  const sp = spielVon(m.spiel);
  const e = S.installiert[m.id];
  const deps = (m.abhaengigkeiten || []).map((id) => S.mods.find((x) => x.id === id) || { id, name: id });
  const hatExe = (m.dateien || []).some((d) => d.art === 'exe');
  dialog([
    modBild(m, { gross: true }),
    h('div', { class: 'dkopf' },
      h('div', {}, h('h2', {}, m.name), h('div', { class: 'meta', style: { color: 'var(--leise)' } }, `${sp ? sp.name : m.spiel} · Version ${m.version} · von ${m.autor || 'Admin'} · ${datum(m.veroeffentlicht)}`)),
      h('button', { class: 'mini x', onclick: schliesseDialog, title: 'Schließen' }, '✕')),
    h('div', { class: 'dinhalt' },
      m.nurEinzelspieler ? h('div', { class: 'warnbox' }, '⚠ Nur im Einzelspieler bzw. Offline-Modus verwenden. In Online-Spielen kann das zu einem Bann führen.') : null,
      hatExe ? h('div', { class: 'infobox' }, 'Enthält ein Programm (.exe). Windows SmartScreen oder dein Virenscanner fragen eventuell nach – das ist bei Trainern und Cheat-Menüs leider normal. Installiere nur, wenn du dem Admin vertraust.') : null,
      h('p', { class: 'besch' }, m.beschreibung || 'Keine Beschreibung.'),
      h('div', { class: 'fakten' },
        h('div', {}, h('small', {}, 'Kategorie'), katName(m.kategorie)),
        h('div', {}, h('small', {}, 'Größe'), groesse((m.dateien || []).reduce((a, d) => a + (d.groesse || 0), 0))),
        h('div', {}, h('small', {}, 'Status'), e ? `Installiert (v${e.version})` : 'Nicht installiert'),
        h('div', {}, h('small', {}, 'Braucht'), deps.length ? deps.map((d) => d.name).join(', ') : 'nichts weiter')),
      h('div', { style: { color: 'var(--leise)', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '.6px' } }, 'Dateien'),
      h('div', { class: 'dateiliste' }, (m.dateien || []).map((d) => h('div', {}, h('b', {}, d.name), h('span', { class: 'marke' }, d.art), h('span', { class: 'pfad' }, `${zielText(sp, d)} · ${groesse(d.groesse)}`)))),
      !sp || !sp.pfad ? h('div', { class: 'warnbox' }, `${sp ? sp.name : 'Das Spiel'} wurde auf diesem PC nicht gefunden. Beim Installieren wirst du nach dem Spielordner gefragt.`) : null,
      h('div', { class: 'knopfreihe' },
        e ? (e.starter || []).map((p) => h('button', { class: 'knopf', onclick: () => starteExe(m.id, p) }, `▶ ${p.split(/[\\/]/).pop()} starten`)) : null,
        e ? h('button', { class: 'knopf gefahr', onclick: () => deinstalliere(m.id, m.name) }, 'Deinstallieren') : null,
        e && modStatus(m).art === 'aktuell' ? h('button', { class: 'knopf', onclick: () => installiere(m, { reparieren: true }) }, 'Neu installieren') : null,
        installKnopf(m))),
  ]);
}

function zielText(sp, d) {
  const z = d.ziel || (d.art === 'exe' ? '@werkzeuge' : '@spiel');
  if (z === '@spiel') return 'Spielordner';
  if (z === '@werkzeuge') return 'Werkzeug-Ordner der App';
  if (z.startsWith('@')) return (sp && sp.ziele && sp.ziele[z.slice(1)]) || z;
  return z;
}

// ---------- Aktionen ----------
async function installiere(m, { reparieren = false } = {}) {
  let sp = spielVon(m.spiel);
  if (!sp) { toast('Unbekanntes Spiel.', 'schlecht'); return; }
  if (!sp.pfad) {
    const ok = await frage(`${sp.name} nicht gefunden`, `Damit „${m.name}“ installiert werden kann, brauche ich den Spielordner von ${sp.name}.\nNormalerweise ist das …\\steamapps\\common\\${(sp.ordner && sp.ordner[0]) || sp.name}`, { ja: 'Ordner wählen' });
    if (!ok) return;
    setzeZustand(await ruf(awd.ordnerWaehlen(sp.id)));
    sp = spielVon(m.spiel);
    if (!sp.pfad) return;
  }
  const exes = (m.dateien || []).filter((d) => d.art === 'exe');
  if (m.kategorie === 'cheat' || exes.length) {
    const ok = await frage(`${m.name} installieren?`,
      [m.kategorie === 'cheat' ? 'Das ist ein Cheat-Menü – bitte nur im Einzelspieler benutzen, niemals online.' : null,
        exes.length ? `Enthält ${exes.length === 1 ? 'ein Programm' : `${exes.length} Programme`}: ${exes.map((d) => d.name).join(', ')}.` : null].filter(Boolean).join('\n\n'),
      { ja: reparieren ? 'Neu installieren' : 'Installieren' });
    if (!ok) return;
  }
  schliesseDialog();
  try {
    const r = await ruf(awd.installieren(m.id));
    setzeZustand(r.zustand);
    const mit = r.installiert.filter((id) => id !== m.id).map((id) => (S.mods.find((x) => x.id === id) || { name: id }).name);
    toast(`${m.name} ${reparieren ? 'neu ' : ''}installiert${mit.length ? ` (mit ${mit.join(', ')})` : ''}.`, 'gut');
    for (const s of r.zuStarten || []) {
      if (await frage('Programm ausführen?', `„${s.name}“ gehört zu dieser Mod und muss einmal ausgeführt werden (z. B. ein Installer).`, { ja: 'Jetzt ausführen', nein: 'Später' })) await starteExe(s.mod, s.pfad);
    }
  } catch { $('fortschritt').hidden = true; }
}

async function alleUpdates() {
  for (const u of [...S.updates]) {
    const m = S.mods.find((x) => x.id === u.id);
    if (!m) continue;
    try { const r = await ruf(awd.installieren(m.id)); setzeZustand(r.zustand); toast(`${m.name} → ${m.version}`, 'gut'); } catch { $('fortschritt').hidden = true; break; }
  }
}

async function deinstalliere(id, name) {
  if (!(await frage(`${name} deinstallieren?`, 'Alle Dateien der Mod werden entfernt und überschriebene Originaldateien zurückgelegt.', { ja: 'Deinstallieren', gefahr: true }))) return;
  try {
    const r = await ruf(awd.deinstallieren(id));
    setzeZustand(r.zustand);
    toast(r.probleme && r.probleme.length ? `${name} entfernt, aber: ${r.probleme[0]}` : `${name} deinstalliert.`, r.probleme && r.probleme.length ? '' : 'gut');
  } catch { /* Meldung kam */ }
}

async function starteExe(modId, pfad) {
  try { await ruf(awd.modStarten(modId, pfad)); toast(`${pfad.split(/[\\/]/).pop()} gestartet.`); } catch { /* Meldung kam */ }
}

// ---------- Admin ----------
function neuesFormular() {
  return { modId: '', spiel: '', name: '', version: '1.0.0', kategorie: 'mod', beschreibung: '', nurEinzelspieler: false, abhaengigkeiten: [], dateien: [], bild: null };
}
function neuesSpielFormular() { return { id: '', name: '', steam: '', ordner: '', exe: '', ziele: '', hinweis: '', epicNamen: '', gogNamen: '' }; }

function feld(label, input, { voll = false, hilfe = null } = {}) {
  return h('div', { class: `feld ${voll ? 'voll' : ''}` }, h('label', {}, label), input, hilfe ? h('small', {}, hilfe) : null);
}
function eingabe(obj, key, attrs = {}) {
  const el = h(attrs.mehrzeilig ? 'textarea' : 'input', { ...attrs, mehrzeilig: null, value: obj[key] ?? '' });
  el.addEventListener('input', () => { obj[key] = el.value; });
  return el;
}

function ansichtAdmin() {
  const a = S.admin;
  const kopf = h('div', { class: 'kopf' }, h('div', {}, h('h1', {}, 'Admin'), h('p', {}, a.angemeldet ? `Angemeldet als ${a.login} · schreibt nach ${a.repo}` : 'Nur der Admin kann Mods hochladen. Alle anderen können sie sehen und installieren.')),
    a.angemeldet ? h('div', { class: 'rechts' }, h('button', { class: 'knopf', onclick: async () => setzeZustand(await ruf(awd.admin.katalogDirekt())) }, 'Katalog direkt laden'), h('button', { class: 'knopf', onclick: async () => setzeZustand(await ruf(awd.admin.abmelden())) }, 'Abmelden')) : null);

  if (!a.eingerichtet) return [kopf, adminEinrichten()];
  if (!a.angemeldet) return [kopf, adminAnmelden()];
  const tabs = h('div', { class: 'tabs' }, [['upload', 'Mod hochladen'], ['verwalten', 'Mods verwalten'], ['spiele', 'Spiele']].map(([k, t]) => h('button', { class: ui.adminTab === k ? 'aktiv' : '', onclick: () => { ui.adminTab = k; zeichne(); } }, t)));
  return [kopf, tabs, ui.adminTab === 'upload' ? adminUpload() : ui.adminTab === 'verwalten' ? adminVerwalten() : adminSpiele()];
}

function adminEinrichten() {
  const d = { token: '', passwort: '', passwort2: '' };
  const fehler = h('div');
  const knopf = h('button', { class: 'knopf haupt-k' }, 'Admin einrichten');
  knopf.addEventListener('click', async () => {
    leeren(fehler);
    if (d.passwort !== d.passwort2) { fehler.append(h('div', { class: 'warnbox' }, 'Die Passwörter sind nicht gleich.')); return; }
    knopf.disabled = true; knopf.textContent = 'Prüfe Token …';
    try {
      const r = await ruf(awd.admin.einrichten({ token: d.token, passwort: d.passwort }), { still: true });
      if (r.warnung) toast(r.warnung, 'schlecht');
      toast('Admin eingerichtet – du bist angemeldet.', 'gut');
      setzeZustand(await ruf(awd.zustand()));
    } catch (e) { fehler.append(h('div', { class: 'warnbox' }, e.message)); knopf.disabled = false; knopf.textContent = 'Admin einrichten'; }
  });
  return h('div', { class: 'panel schmal', style: { maxWidth: '680px' } },
    h('h2', {}, 'Admin auf diesem PC einrichten'),
    h('p', {}, 'Einmalig. Danach reicht dein Admin-Passwort.'),
    h('div', { class: 'infobox' }, h('b', {}, 'So geht’s:'),
      h('ol', {},
        h('li', {}, 'Auf GitHub das Repo ', h('code', {}, S.app.repo), ' anlegen – ', h('b', {}, 'öffentlich'), ', sonst können andere nichts laden. ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); awd.linkOeffnen('https://github.com/new'); } }, 'Neues Repo')),
        h('li', {}, 'Ein Fine-grained-Token erstellen: nur dieses eine Repo, Berechtigung „Contents: Read and write“. ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); awd.linkOeffnen('https://github.com/settings/personal-access-tokens/new'); } }, 'Token erstellen')),
        h('li', {}, 'Token hier einfügen und ein eigenes Admin-Passwort wählen (mind. 10 Zeichen).'))),
    h('div', { class: 'formular', style: { gridTemplateColumns: '1fr' } },
      feld('GitHub-Token', eingabe(d, 'token', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off' }), { hilfe: 'Wird mit deinem Passwort verschlüsselt und nur auf diesem PC gespeichert. Niemals jemandem zeigen.' }),
      feld('Admin-Passwort', eingabe(d, 'passwort', { type: 'password', autocomplete: 'new-password' })),
      feld('Passwort wiederholen', eingabe(d, 'passwort2', { type: 'password', autocomplete: 'new-password' }))),
    fehler,
    h('div', { class: 'knopfreihe', style: { marginTop: '14px' } }, knopf));
}

function adminAnmelden() {
  const d = { passwort: '' };
  const fehler = h('div');
  const inp = eingabe(d, 'passwort', { type: 'password', placeholder: 'Admin-Passwort', autocomplete: 'current-password' });
  const los = async () => {
    leeren(fehler);
    try { await ruf(awd.admin.anmelden(d.passwort), { still: true }); toast('Willkommen zurück!', 'gut'); setzeZustand(await ruf(awd.katalogLaden())); } catch (e) { fehler.append(h('div', { class: 'warnbox' }, e.message)); }
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') los(); });
  setTimeout(() => inp.focus(), 0);
  return h('div', { class: 'panel schmal' },
    h('h2', {}, 'Anmelden'), h('p', {}, `Admin ${S.admin.login || ''} ist auf diesem PC eingerichtet.`),
    feld('Passwort', inp), fehler,
    h('div', { class: 'knopfreihe', style: { marginTop: '14px', justifyContent: 'space-between' } },
      h('button', { class: 'knopf gefahr', onclick: async () => setzeZustand(await ruf(awd.admin.zuruecksetzen())) }, 'Zurücksetzen'),
      h('button', { class: 'knopf haupt-k', onclick: los }, 'Anmelden')));
}

function zielOptionen(sp) {
  const o = [['@spiel', 'Spielordner']];
  for (const [k, v] of Object.entries((sp && sp.ziele) || {})) o.push([`@${k}`, `${k} → ${v}`]);
  o.push(['@werkzeuge', 'App-Ordner (Trainer/Tools)'], ['eigen', 'Eigener Pfad …']);
  return o;
}

function modVorlage(m) {
  Object.assign(F, { modId: m.id, spiel: m.spiel, name: m.name, version: naechsteVersion(m.version), kategorie: m.kategorie, beschreibung: m.beschreibung || '', nurEinzelspieler: !!m.nurEinzelspieler, abhaengigkeiten: [...(m.abhaengigkeiten || [])] });
  F.vorlageDateien = (m.dateien || []).map((d) => ({ name: d.name, art: d.art, ziel: d.ziel, ausfuehren: d.ausfuehren, ersteEbeneUeberspringen: d.ersteEbeneUeberspringen }));
}

function adminUpload() {
  const sp = spielVon(F.spiel);
  const zeichneNeu = () => zeichne();

  const spielSel = h('select', {}, h('option', { value: '' }, '– Spiel wählen –'), S.spiele.map((s) => h('option', { value: s.id }, s.name)));
  spielSel.value = F.spiel;
  spielSel.addEventListener('change', () => { Object.assign(F, neuesFormular(), { spiel: spielSel.value }); zeichneNeu(); });

  const vorhandene = F.spiel ? S.mods.filter((m) => m.spiel === F.spiel) : [];
  const modSel = h('select', {}, h('option', { value: '' }, '– Neue Mod –'), vorhandene.map((m) => h('option', { value: m.id }, `${m.name} (v${m.version})`)));
  modSel.value = F.modId;
  modSel.addEventListener('change', () => {
    const m = vorhandene.find((x) => x.id === modSel.value);
    if (m) modVorlage(m); else Object.assign(F, neuesFormular(), { spiel: F.spiel });
    zeichneNeu();
  });

  const katSel = h('select', {}, Object.entries(S.kategorien).map(([k, t]) => h('option', { value: k }, t)));
  katSel.value = F.kategorie;
  katSel.addEventListener('change', () => { F.kategorie = katSel.value; if (F.kategorie === 'cheat') F.nurEinzelspieler = true; zeichneNeu(); });

  const einzel = h('input', { type: 'checkbox', checked: F.nurEinzelspieler });
  einzel.addEventListener('change', () => { F.nurEinzelspieler = einzel.checked; });

  const depBox = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '10px 18px' } },
    S.mods.filter((m) => m.spiel === F.spiel && m.id !== F.modId).map((m) => {
      const c = h('input', { type: 'checkbox', checked: F.abhaengigkeiten.includes(m.id) });
      c.addEventListener('change', () => { F.abhaengigkeiten = c.checked ? [...new Set([...F.abhaengigkeiten, m.id])] : F.abhaengigkeiten.filter((x) => x !== m.id); });
      return h('label', { class: 'haken' }, c, `${m.name}${m.kategorie === 'loader' ? ' (Loader)' : ''}`);
    }));

  const dateiZeilen = F.dateien.map((d, i) => {
    const art = h('select', {}, [['zip', 'ZIP entpacken'], ['datei', 'Datei kopieren'], ['exe', 'Programm (.exe)']].map(([v, t]) => h('option', { value: v }, t)));
    art.value = d.art;
    art.addEventListener('change', () => { d.art = art.value; d.ziel = d.art === 'exe' ? '@werkzeuge' : '@spiel'; zeichneNeu(); });
    const opts = zielOptionen(sp);
    const ziel = h('select', {}, opts.map(([v, t]) => h('option', { value: v }, t)));
    const istEigen = !opts.some(([v]) => v === d.ziel);
    ziel.value = istEigen ? 'eigen' : d.ziel;
    ziel.addEventListener('change', () => { d.ziel = ziel.value === 'eigen' ? '' : ziel.value; zeichneNeu(); });
    let extra;
    if (ziel.value === 'eigen') {
      extra = h('input', { placeholder: 'z. B. Data/Scripts', value: d.ziel });
      extra.addEventListener('input', () => { d.ziel = extra.value; });
    } else if (d.art === 'zip') {
      const c = h('input', { type: 'checkbox', checked: d.ersteEbeneUeberspringen });
      c.addEventListener('change', () => { d.ersteEbeneUeberspringen = c.checked; });
      extra = h('label', { class: 'haken', title: 'Wenn alles in der ZIP in einem einzigen Ordner steckt, diesen Ordner weglassen' }, c, 'Oberen Ordner weglassen');
    } else if (d.art === 'exe') {
      extra = h('select', {}, [['starter', 'Start-Knopf in der App'], ['einmal', 'Nach Installation 1× ausführen'], ['nie', 'Nur kopieren']].map(([v, t]) => h('option', { value: v }, t)));
      extra.value = d.ausfuehren || 'starter';
      extra.addEventListener('change', () => { d.ausfuehren = extra.value; });
    } else extra = h('span');
    return h('div', { class: 'uploadZeile' },
      h('div', { class: 'name', title: d.name }, d.name, h('small', {}, groesse(d.groesse))),
      art, ziel, extra,
      h('button', { class: 'mini', title: 'Entfernen', onclick: () => { F.dateien.splice(i, 1); zeichneNeu(); } }, '✕'));
  });

  const dateiKnopf = h('button', { class: 'knopf', onclick: async () => {
    const neu = await ruf(awd.admin.dateienWaehlen('mod'));
    for (const n of neu) {
      const art = /\.zip$/i.test(n.name) ? 'zip' : /\.exe$/i.test(n.name) ? 'exe' : 'datei';
      const v = (F.vorlageDateien || []).find((x) => x.name.toLowerCase() === n.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-')) || (F.vorlageDateien || []).find((x) => x.art === art);
      F.dateien.push({ ...n, art, ziel: v ? v.ziel : (art === 'exe' ? '@werkzeuge' : '@spiel'), ausfuehren: v ? v.ausfuehren : 'starter', ersteEbeneUeberspringen: v ? !!v.ersteEbeneUeberspringen : false });
    }
    zeichneNeu();
  } }, '+ Dateien hinzufügen');

  const bildKnopf = h('button', { class: 'knopf', onclick: async () => { const b = await ruf(awd.admin.dateienWaehlen('bild')); if (b[0]) { F.bild = b[0]; zeichneNeu(); } } }, F.bild ? `Bild: ${F.bild.name}` : 'Vorschaubild wählen (optional)');

  const senden = h('button', { class: 'knopf haupt-k' }, F.modId ? `Version ${F.version} veröffentlichen` : 'Veröffentlichen');
  senden.addEventListener('click', async () => {
    if (!F.spiel) { toast('Bitte ein Spiel wählen.', 'schlecht'); return; }
    if (!F.dateien.length) { toast('Bitte Dateien hinzufügen.', 'schlecht'); return; }
    const ok = await frage('Veröffentlichen?', `„${F.name}“ v${F.version} für ${sp ? sp.name : F.spiel} wird hochgeladen und ist dann für ALLE sichtbar.\n\nHast du die Mod selbst getestet?`, { ja: 'Ja, veröffentlichen' });
    if (!ok) return;
    senden.disabled = true;
    try {
      const z = await ruf(awd.admin.veroeffentlichen({
        modId: F.modId || null, spiel: F.spiel, name: F.name, version: F.version, kategorie: F.kategorie, beschreibung: F.beschreibung,
        nurEinzelspieler: F.nurEinzelspieler, abhaengigkeiten: F.abhaengigkeiten,
        dateien: F.dateien.map((d) => ({ id: d.id, art: d.art, ziel: d.ziel, ausfuehren: d.art === 'exe' ? d.ausfuehren : undefined, ersteEbeneUeberspringen: d.ersteEbeneUeberspringen })),
        bildId: F.bild ? F.bild.id : null,
      }));
      toast(`„${F.name}“ ist online!`, 'gut');
      const spiel = F.spiel;
      Object.assign(F, neuesFormular(), { spiel });
      setzeZustand(z);
    } catch { $('fortschritt').hidden = true; senden.disabled = false; }
  });

  return h('div', { class: 'panel' },
    h('h2', {}, F.modId ? `Neue Version: ${F.name}` : 'Neue Mod hochladen'),
    h('p', {}, 'Dateien landen als GitHub-Release im Mod-Repo, der Eintrag im Katalog. Erlaubt: ZIP, EXE, DLL, PAK, ESP … bis 2 GB pro Datei.'),
    h('div', { class: 'formular' },
      feld('Spiel', spielSel, { hilfe: 'Spiel fehlt? Unter „Spiele“ hinzufügen.' }),
      feld('Neue Mod oder neue Version?', modSel),
      feld('Name', eingabe(F, 'name', { placeholder: 'z. B. Unendlich Ausdauer' })),
      feld('Version', eingabe(F, 'version', { placeholder: '1.0.0' })),
      feld('Kategorie', katSel),
      feld('Einzelspieler', h('label', { class: 'haken' }, einzel, 'Nur Einzelspieler/Offline (Pflicht bei Cheats)')),
      feld('Beschreibung', eingabe(F, 'beschreibung', { mehrzeilig: true, placeholder: 'Was macht die Mod? Wie benutzt man sie (Tasten, Menü …)? Bekannte Probleme?' }), { voll: true }),
      F.spiel ? feld('Braucht (wird automatisch mitinstalliert)', depBox.childNodes.length ? depBox : h('small', {}, 'Noch keine anderen Mods für dieses Spiel.'), { voll: true }) : null,
      F.kategorie === 'cheat' ? h('div', { class: 'feld voll' }, h('div', { class: 'warnbox' }, 'Cheat-Menüs bitte nur für Spiele bzw. Modi ohne Online-Anti-Cheat. Für Online-Spiele wird nichts hochgeladen – das schadet anderen Spielern und bringt deine Nutzer in Bann-Gefahr.')) : null,
      h('div', { class: 'feld voll' }, h('label', {}, 'Dateien'), h('div', { class: 'uploads' }, dateiZeilen.length ? dateiZeilen : h('small', { style: { color: 'var(--leise)' } }, 'Noch keine Dateien.')), h('div', { style: { display: 'flex', gap: '8px', marginTop: '6px' } }, dateiKnopf, bildKnopf))),
    h('div', { class: 'knopfreihe', style: { marginTop: '18px' } }, senden));
}

function adminVerwalten() {
  const mods = [...S.mods].sort((a, b) => ((spielVon(a.spiel) || {}).name || '').localeCompare((spielVon(b.spiel) || {}).name || '', 'de') || a.name.localeCompare(b.name, 'de'));
  if (!mods.length) return h('div', { class: 'leer' }, h('b', {}, 'Noch keine Mods'), 'Lade unter „Mod hochladen“ die erste hoch.');
  return h('table', { class: 'tabelle' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Mod'), h('th', {}, 'Spiel'), h('th', {}, 'Version'), h('th', {}, 'Kategorie'), h('th', {}, ''))),
    h('tbody', {}, mods.map((m) => h('tr', {},
      h('td', {}, h('b', {}, m.name), m.versteckt ? h('span', { class: 'marke versteckt', style: { marginLeft: '8px' } }, 'versteckt') : null, h('div', { class: 'pfad' }, m.id)),
      h('td', {}, (spielVon(m.spiel) || {}).name || m.spiel),
      h('td', {}, `v${m.version}`, h('div', { class: 'pfad' }, datum(m.veroeffentlicht))),
      h('td', {}, katName(m.kategorie)),
      h('td', { class: 'r' },
        h('button', { class: 'knopf', style: { marginRight: '6px' }, onclick: () => { Object.assign(F, neuesFormular()); modVorlage(m); ui.adminTab = 'upload'; zeichne(); } }, 'Neue Version'),
        h('button', { class: 'knopf', style: { marginRight: '6px' }, onclick: () => bearbeiteMod(m) }, 'Bearbeiten'),
        h('button', { class: 'knopf', style: { marginRight: '6px' }, onclick: async () => setzeZustand(await ruf(awd.admin.verstecken(m.id, !m.versteckt))) }, m.versteckt ? 'Zeigen' : 'Verstecken'),
        h('button', { class: 'knopf gefahr', onclick: async () => { try { setzeZustand(await ruf(awd.admin.loeschen(m.id))); } catch { /* Meldung */ } } }, 'Löschen'))))));
}

function bearbeiteMod(m) {
  const d = { name: m.name, beschreibung: m.beschreibung || '' };
  const kat = h('select', {}, Object.entries(S.kategorien).map(([k, t]) => h('option', { value: k }, t)));
  kat.value = m.kategorie;
  const einzel = h('input', { type: 'checkbox', checked: m.nurEinzelspieler });
  dialog([
    h('div', { class: 'dkopf' }, h('h2', {}, `${m.name} bearbeiten`), h('button', { class: 'mini x', onclick: schliesseDialog }, '✕')),
    h('div', { class: 'dinhalt' },
      h('div', { class: 'formular' },
        feld('Name', eingabe(d, 'name')), feld('Kategorie', kat),
        feld('Beschreibung', eingabe(d, 'beschreibung', { mehrzeilig: true }), { voll: true }),
        h('label', { class: 'haken feld voll' }, einzel, 'Nur Einzelspieler')),
      h('div', { class: 'knopfreihe', style: { marginTop: '16px' } },
        h('button', { class: 'knopf', onclick: schliesseDialog }, 'Abbrechen'),
        h('button', { class: 'knopf haupt-k', onclick: async () => {
          try { setzeZustand(await ruf(awd.admin.bearbeiten(m.id, { name: d.name, beschreibung: d.beschreibung, kategorie: kat.value, nurEinzelspieler: einzel.checked }))); schliesseDialog(); toast('Gespeichert.', 'gut'); } catch { /* Meldung */ }
        } }, 'Speichern'))),
  ]);
}

function adminSpiele() {
  const zieleText = (z) => Object.entries(z || {}).map(([k, v]) => `${k} = ${v}`).join('\n');
  const ladeInsFormular = (s) => { Object.assign(G, { id: s.id || '', name: s.name || '', steam: s.steam || s.appid || '', ordner: (s.ordner || []).join(', '), exe: s.exe || '', ziele: zieleText(s.ziele), hinweis: s.hinweis || '', epicNamen: (s.epicNamen || []).join(', '), gogNamen: (s.gogNamen || []).join(', ') }); zeichne(); };
  const speichern = async () => {
    const ziele = {};
    for (const zeile of String(G.ziele).split('\n')) { const m = zeile.match(/^\s*([a-z0-9-]+)\s*=\s*(.+?)\s*$/i); if (m) ziele[m[1].toLowerCase()] = m[2].replace(/\\/g, '/'); }
    try {
      setzeZustand(await ruf(awd.admin.spielSpeichern({ id: G.id || slug(G.name), name: G.name.trim(), steam: G.steam || undefined, ordner: G.ordner, exe: G.exe.trim() || undefined, ziele, hinweis: G.hinweis.trim() || undefined, epicNamen: G.epicNamen, gogNamen: G.gogNamen })));
      toast(`${G.name} gespeichert.`, 'gut');
      Object.assign(G, neuesSpielFormular());
      zeichne();
    } catch { /* Meldung */ }
  };
  const unbekannt = S.unbekannteInstallationen || [];
  return [
    unbekannt.length ? h('div', { class: 'panel' }, h('h2', {}, 'Auf diesem PC gefunden, aber noch ohne Profil'), h('p', {}, 'Mit einem Klick als Spiel übernehmen.'),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } }, unbekannt.slice(0, 60).map((g) => h('button', { class: 'knopf', onclick: () => ladeInsFormular({ name: g.name, steam: g.appid, ordner: [g.ordner] }) }, `+ ${g.name} (${g.quelle})`)))) : null,
    h('div', { class: 'panel' },
      h('h2', {}, G.id && S.spiele.some((s) => s.id === G.id) ? `${G.name} bearbeiten` : 'Spiel hinzufügen'),
      h('p', {}, 'Profile kommen in den Katalog – alle Nutzer sehen neue Spiele sofort, ohne App-Update.'),
      h('div', { class: 'formular' },
        feld('Name', eingabe(G, 'name', { placeholder: 'z. B. Bellwright' })),
        feld('Steam-App-ID', eingabe(G, 'steam', { placeholder: 'z. B. 1812450' }), { hilfe: 'Steht in der Steam-Shop-Adresse: store.steampowered.com/app/<ID>' }),
        feld('Ordnernamen', eingabe(G, 'ordner', { placeholder: 'Bellwright' }), { hilfe: 'Name des Installationsordners, mehrere mit Komma.' }),
        feld('Haupt-EXE (relativ)', eingabe(G, 'exe', { placeholder: 'z. B. Bin/Win64/Spiel.exe' })),
        feld('Epic-Namen', eingabe(G, 'epicNamen', { placeholder: 'optional' })),
        feld('GOG-Namen', eingabe(G, 'gogNamen', { placeholder: 'optional' })),
        feld('Mod-Ziele (eins pro Zeile: name = Pfad)', eingabe(G, 'ziele', { mehrzeilig: true, placeholder: 'win64 = Phoenix/Binaries/Win64\npaks = Phoenix/Content/Paks/~mods' }), { voll: true, hilfe: 'In Mods wählbar als @name. Pfade immer relativ zum Spielordner.' }),
        feld('Hinweis für Nutzer', eingabe(G, 'hinweis', { placeholder: 'z. B. Cheats nur im Einzelspieler' }), { voll: true })),
      h('div', { class: 'knopfreihe', style: { marginTop: '16px' } },
        h('button', { class: 'knopf', onclick: () => { Object.assign(G, neuesSpielFormular()); zeichne(); } }, 'Leeren'),
        h('button', { class: 'knopf haupt-k', onclick: speichern }, 'Spiel speichern'))),
    h('table', { class: 'tabelle' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Spiel'), h('th', {}, 'Herkunft'), h('th', {}, 'Mods'), h('th', {}, ''))),
      h('tbody', {}, S.spiele.map((s) => h('tr', {},
        h('td', {}, h('b', {}, s.name), h('div', { class: 'pfad' }, s.pfad || 'nicht installiert')),
        h('td', {}, s.eingebaut ? 'eingebaut' : 'Katalog'),
        h('td', {}, String(S.mods.filter((m) => m.spiel === s.id).length)),
        h('td', { class: 'r' },
          h('button', { class: 'knopf', style: { marginRight: '6px' }, onclick: () => ladeInsFormular(s) }, 'Bearbeiten'),
          !s.eingebaut ? h('button', { class: 'knopf gefahr', onclick: async () => { try { setzeZustand(await ruf(awd.admin.spielLoeschen(s.id))); } catch { /* Meldung */ } } }, 'Entfernen') : null))))),
  ];
}

// ---------- Zeichnen ----------
function zeichne() {
  if (!S) return;
  zeichneSeite();
  const b = $('banner');
  leeren(b);
  b.hidden = true;
  if (S.managerUpdate) {
    b.hidden = false; b.className = 'banner info';
    b.append(`Neue Version von AIs Wet Dream: ${S.managerUpdate.version}`, S.managerUpdate.download ? h('button', { class: 'knopf', onclick: () => awd.linkOeffnen(S.managerUpdate.download) }, 'Herunterladen') : null);
  } else if (S.katalog.fehler) {
    b.hidden = false; b.className = 'banner';
    b.append(S.katalog.fehler, h('button', { class: 'knopf', onclick: async () => setzeZustand(await ruf(awd.katalogLaden())) }, 'Erneut versuchen'));
  }
  const inhalt = leeren($('inhalt'));
  const teile = ui.ansicht === 'spiel' ? ansichtSpiel() : ui.ansicht === 'installiert' ? ansichtInstalliert() : ui.ansicht === 'admin' ? ansichtAdmin() : ansichtEntdecken();
  inhalt.append(...[].concat(teile).filter(Boolean));
}

(async function start() {
  S = await ruf(awd.zustand());
  zeichne();
  try { S = await ruf(awd.katalogLaden(), { still: true }); } catch { /* Banner zeigt es */ }
  try { S = await ruf(awd.spieleErkennen(), { still: true }); } catch { /* egal */ }
  zeichne();
}());
