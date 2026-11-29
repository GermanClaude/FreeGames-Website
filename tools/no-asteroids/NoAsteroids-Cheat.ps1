# No Asteroids - Cheat-Menue (nur Solo/Offline) - Installer / Entferner
# Baut ein Cheat-Menue (Taste Entf) in deine lokale Spielinstallation ein.
# Vorher wird automatisch ein Backup angelegt (app.asar.original).
# Nutzung: in PowerShell ausfuehren. Es fragt dann: 1 = installieren, 2 = entfernen.

$ErrorActionPreference = 'Stop'
$NA_VERSION = '1.1'

$CHEAT_JS = @'
/* NA-Cheatmenue fuer "No Asteroids" \u2013 nur Solo/Offline.
   Entf = Menue auf/zu. Wird vom Patcher als Inline-Skript in index.html eingebaut.
   Haken im Spielcode (vom Patcher gesetzt):
     globalThis.__naGame  = Spielobjekt (State, coop, changed() ...)
     globalThis.__naApi   = Listen (Skills, Upgrades, Erze ...)
     globalThis.__naMul(t)  -> Preisfaktor fuer Erz t
     globalThis.__naFree(g) -> true = Kauf kostet nichts */
(function () {
  'use strict';
  if (globalThis.__naCheatLoaded) return;
  globalThis.__naCheatLoaded = true;

  var KEY = 'na-cheat-v1';
  var S = { pct: {}, free: false, inf: false, infAmount: 100000000, blockAch: true };
  try { var saved = JSON.parse(localStorage.getItem(KEY) || '{}'); for (var k in saved) S[k] = saved[k]; } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  var used = false; // in dieser Sitzung schon gecheatet?

  function game() { return globalThis.__naGame || null; }
  function api() { return globalThis.__naApi || {}; }
  function get(fn) { try { return fn(); } catch (e) { return undefined; } }
  function online(g) {
    g = g || game();
    if (!g) return false;
    var c = get(function () { return g.coop; });
    if (!c) return false;
    return !!(get(function () { return c.hosting; }) || get(function () { return c.client; }));
  }
  function active() { var g = game(); return !!(g && g.state && !online(g)); }
  function anyCheatOn() {
    if (S.free || S.inf) return true;
    for (var k in S.pct) if (S.pct[k]) return true;
    return false;
  }

  // ---- Haken, die der Spielcode aufruft ----
  globalThis.__naMul = function (t) {
    if (!active()) return 1;
    var p = S.pct[t];
    if (!p) return 1;
    return Math.max(0, 1 + p / 100);
  };
  globalThis.__naFree = function (g) {
    if (!S.free) return false;
    if (online(g)) return false;
    used = true;
    return true;
  };

  // ---- Hilfen ----
  function fmt(n) { n = Math.floor(Number(n) || 0); return n.toLocaleString('de-DE'); }
  function list(x) { if (!x) return []; if (Array.isArray(x)) return x; return Object.keys(x).map(function (k) { return x[k]; }); }
  function nameOf(d) { var n = get(function () { return d.name; }); return (typeof n === 'string' && n) ? n : d.id; }
  function apply(statsToo) {
    var g = game(); if (!g) return;
    used = true;
    if (statsToo && typeof g.shiftStats === 'function') { try { g.stats = g.shiftStats(); } catch (e) {} }
    try { g.changed(); } catch (e) { try { g.refreshHub && g.refreshHub(); } catch (e2) {} }
    render();
  }
  var LABELS = {
    luck: 'Gl\u00fcck', power: 'Schlagkraft', rate: 'Tempo', radius: 'Radius', air: 'Luft', cargo: 'Ladung',
    yield: 'Ausbeute', buyers: 'H\u00e4ndler', legs: 'Beine', jet: 'Jetpack', tether: 'Seil', scan: 'Scanner',
    lamp: 'Lampe', compact: 'Verdichter', caliber: 'Kaliber', hold: 'Magazin', blast: 'Sprengkraft', stock: 'Vorrat'
  };
  function label(d) { var n = nameOf(d); return (n === d.id && LABELS[d.id]) ? LABELS[d.id] : n; }

  // ---- Oberflaeche ----
  var css = '' +
    '#nacheat{position:fixed;top:4vh;right:2vw;width:min(560px,94vw);max-height:92vh;overflow:auto;z-index:2147483647;' +
    'background:rgba(12,16,24,.97);color:#e8eef7;font:14px/1.35 system-ui,Segoe UI,sans-serif;border:1px solid #3b82f6;' +
    'border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.6);padding:12px 14px;user-select:none}' +
    '#nacheat[hidden]{display:none}#nacheat h2{margin:0 0 4px;font-size:18px;color:#93c5fd}' +
    '#nacheat .sub{color:#94a3b8;font-size:12px;margin-bottom:8px}' +
    '#nacheat details{border-top:1px solid #1e293b;padding:6px 0}#nacheat summary{cursor:pointer;font-weight:600;color:#bfdbfe}' +
    '#nacheat .row{display:flex;align-items:center;gap:6px;margin:4px 0}#nacheat .row .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '#nacheat button{background:#1e3a8a;color:#fff;border:0;border-radius:6px;padding:4px 9px;cursor:pointer;font:inherit}' +
    '#nacheat button:hover{background:#2563eb}#nacheat button.red{background:#7f1d1d}#nacheat button.red:hover{background:#b91c1c}' +
    '#nacheat input[type=number]{width:92px;background:#0f172a;color:#fff;border:1px solid #334155;border-radius:6px;padding:3px 6px;font:inherit}' +
    '#nacheat input[type=range]{flex:1.3}#nacheat .pct{width:58px;text-align:right;font-variant-numeric:tabular-nums}' +
    '#nacheat .lv{width:62px;text-align:center;font-variant-numeric:tabular-nums}#nacheat label.tg{display:flex;gap:6px;align-items:center;margin:4px 0;cursor:pointer}' +
    '#nacheat .warn{background:#7f1d1d;padding:8px;border-radius:8px;margin:6px 0}#nacheat .ok{color:#86efac}';
  var panel = null;

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var a in attrs) {
      if (a === 'text') e.textContent = attrs[a];
      else if (a.slice(0, 2) === 'on') e.addEventListener(a.slice(2), attrs[a]);
      else e.setAttribute(a, attrs[a]);
    }
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  var openSections = { geld: true };
  function section(id, title, body) {
    var d = el('details', null, [el('summary', { text: title })].concat(body));
    if (openSections[id]) d.open = true;
    d.addEventListener('toggle', function () { openSections[id] = d.open; });
    return d;
  }

  function levelRow(d, getObj, statsToo) {
    var obj = getObj(); if (!obj) return null;
    var max = Number(d.max); if (!isFinite(max)) max = 99;
    var cur = Number(obj[d.id]) || 0;
    function set(v) { var o = getObj(); if (!o) return; o[d.id] = Math.max(0, Math.min(max, Math.round(v))); apply(statsToo); }
    return el('div', { class: 'row' }, [
      el('span', { class: 'nm', text: label(d), title: d.id }),
      el('button', { text: '0', onclick: function () { set(0); } }),
      el('button', { text: '\u2212', onclick: function () { set((Number(getObj()[d.id]) || 0) - 1); } }),
      el('span', { class: 'lv', text: cur + ' / ' + max }),
      el('button', { text: '+', onclick: function () { set((Number(getObj()[d.id]) || 0) + 1); } }),
      el('button', { text: 'Max', onclick: function () { set(max); } })
    ]);
  }

  function render() {
    if (!panel || panel.hidden) return;
    var g = game(), A = api(), st = g && g.state;
    panel.textContent = '';
    panel.appendChild(el('h2', { text: 'No Asteroids \u2013 Cheat-Men\u00fc' }));
    panel.appendChild(el('div', { class: 'sub', text: 'Entf = auf/zu \u00b7 nur Solo/Offline \u00b7 Einstellungen bleiben gespeichert' }));

    if (!g || !st) { panel.appendChild(el('div', { class: 'warn', text: 'Noch kein Spielstand geladen \u2013 starte erst ein Spiel.' })); return; }
    if (online(g)) {
      panel.appendChild(el('div', { class: 'warn', text: 'Online/Koop aktiv \u2013 das Men\u00fc ist gesperrt, damit es nur offline wirkt. Schlie\u00df die Lobby, dann geht es wieder.' }));
      return;
    }

    // Geld
    var amt = el('input', { type: 'number', min: '0', step: '1000', value: String(Math.floor(st.credits)) });
    var free = el('input', { type: 'checkbox' }); free.checked = !!S.free;
    free.addEventListener('change', function () { S.free = free.checked; if (S.free) used = true; save(); });
    var inf = el('input', { type: 'checkbox' }); inf.checked = !!S.inf;
    inf.addEventListener('change', function () { S.inf = inf.checked; if (S.inf) used = true; save(); tick(); render(); });
    function addMoney(n) { var s = game().state; s.credits = Math.max(0, Math.floor(s.credits + n)); apply(false); }
    panel.appendChild(section('geld', 'Geld', [
      el('div', { class: 'row' }, [el('span', { class: 'nm', text: 'Kontostand: ' + fmt(st.credits) })]),
      el('div', { class: 'row' }, [
        amt,
        el('button', { text: 'Setzen', onclick: function () { var v = Number(amt.value); if (isFinite(v) && v >= 0) { game().state.credits = Math.floor(v); apply(false); } } }),
        el('button', { text: '+10.000', onclick: function () { addMoney(1e4); } }),
        el('button', { text: '+1 Mio', onclick: function () { addMoney(1e6); } }),
        el('button', { text: '+100 Mio', onclick: function () { addMoney(1e8); } })
      ]),
      el('label', { class: 'tg' }, [inf, el('span', { text: 'Unendlich Geld (Kontostand bleibt bei ' + fmt(S.infAmount) + ')' })]),
      el('label', { class: 'tg' }, [free, el('span', { text: 'Gratis kaufen (Geld wird beim Kaufen nicht abgezogen)' })])
    ]));

    // Metallpreise
    var mats = list(get(function () { return A.mats(); }));
    var matRows = mats.map(function (m) {
      var t = m.mat, p = Number(S.pct[t]) || 0;
      var nm = get(function () { return A.matName(t); }) || ('Erz ' + t);
      var out = el('span', { class: 'pct', text: (p > 0 ? '+' : '') + p + ' %' });
      var r = el('input', { type: 'range', min: '-100', max: '1000', step: '10', value: String(p) });
      var n = el('input', { type: 'number', min: '-100', max: '1000', step: '10', value: String(p) });
      function setP(v, from) {
        v = Math.max(-100, Math.min(1000, Math.round(Number(v) || 0)));
        if (v) S.pct[t] = v; else delete S.pct[t];
        if (v) used = true;
        out.textContent = (v > 0 ? '+' : '') + v + ' %';
        if (from !== r) r.value = String(v);
        if (from !== n) n.value = String(v);
        save();
      }
      r.addEventListener('input', function () { setP(r.value, r); });
      n.addEventListener('change', function () { setP(n.value, n); });
      return el('div', { class: 'row' }, [el('span', { class: 'nm', text: nm + ' (' + m.price + ')' }), r, n, out]);
    });
    var allN = el('input', { type: 'number', min: '-100', max: '1000', step: '10', value: '0' });
    panel.appendChild(section('preise', 'Metallpreise (\u2212100 % \u2026 +1000 %)', [
      el('div', { class: 'row' }, [
        el('span', { class: 'nm', text: 'Alle auf einmal:' }), allN,
        el('button', { text: 'F\u00fcr alle setzen', onclick: function () { var v = Math.max(-100, Math.min(1000, Math.round(Number(allN.value) || 0))); mats.forEach(function (m) { if (v) S.pct[m.mat] = v; else delete S.pct[m.mat]; }); if (v) used = true; save(); render(); } }),
        el('button', { class: 'red', text: 'Zur\u00fccksetzen', onclick: function () { S.pct = {}; save(); render(); } })
      ]),
      el('div', { class: 'sub', text: '\u2212100 % = wertlos, 0 % = normal, +1000 % = elfmal so viel. Gilt beim Verkaufen und in der Preisanzeige.' })
    ].concat(matRows)));

    // Upgrades
    var groups = [
      ['skills', 'F\u00e4higkeiten (u. a. Gl\u00fcck, Ladung, Luft)', function () { return A.skills(); }, function () { return st.skills; }, true],
      ['toolUps', 'Werkzeug-Upgrades (Schlagkraft, Tempo, Radius)', function () { return A.toolUps(); }, function () { return st.toolUps; }, true],
      ['gunUps', 'Schiffsgesch\u00fctze', function () { return A.gunUps(); }, function () { return st.gunUps; }, true],
      ['chargeUps', 'Sprengladungen', function () { return A.chargeUps(); }, function () { return st.chargeUps; }, false]
    ];
    groups.forEach(function (gr) {
      var defs = list(get(gr[2]));
      if (!defs.length || !get(gr[3])) return;
      var rows = defs.map(function (d) { return levelRow(d, function () { return get(gr[3]); }, gr[4]); });
      rows.unshift(el('div', { class: 'row' }, [
        el('button', { text: 'Alle auf Max', onclick: function () { var o = get(gr[3]); defs.forEach(function (d) { var m = Number(d.max); if (isFinite(m)) o[d.id] = m; }); apply(gr[4]); } }),
        el('button', { class: 'red', text: 'Alle auf 0', onclick: function () { var o = get(gr[3]); defs.forEach(function (d) { o[d.id] = 0; }); apply(gr[4]); } })
      ]));
      panel.appendChild(section(gr[0], gr[1], rows));
    });

    // Drohnen
    var drones = get(function () { return A.drones(); }) || {};
    var dUps = get(function () { return A.droneUps(); }) || {};
    var dRows = [];
    Object.keys(drones).forEach(function (id) {
      var d = drones[id], have = (st.drones || []).indexOf(id) >= 0;
      dRows.push(el('div', { class: 'row' }, [
        el('span', { class: 'nm', text: label(d) + (have ? ' \u2714' : '') }),
        have ? null : el('button', { text: 'Holen', onclick: function () { giveDrone(id); apply(false); } })
      ]));
      if (have && dUps[id]) {
        if (!st.droneUps) st.droneUps = {};
        if (!st.droneUps[id]) st.droneUps[id] = {};
        list(dUps[id]).forEach(function (u) {
          var r = levelRow(u, function () { return game().state.droneUps[id]; }, false);
          if (r) { r.style.paddingLeft = '16px'; dRows.push(r); }
        });
      }
    });
    if (dRows.length) panel.appendChild(section('drohnen', 'Drohnen', dRows));

    // Freischalten
    panel.appendChild(section('frei', 'Alles freischalten', [
      el('div', { class: 'row' }, [
        el('button', { text: 'Alle Werkzeuge', onclick: function () { giveTools(); apply(true); } }),
        el('button', { text: 'Alle Drohnen', onclick: function () { Object.keys(drones).forEach(giveDrone); apply(false); } }),
        el('button', { text: 'ALLES (inkl. Upgrades max)', onclick: function () {
          giveTools(); Object.keys(drones).forEach(giveDrone);
          groups.forEach(function (gr) { var o = get(gr[3]); if (!o) return; list(get(gr[2])).forEach(function (d) { var m = Number(d.max); if (isFinite(m)) o[d.id] = m; }); });
          var s = game().state;
          Object.keys(dUps).forEach(function (id) { if (!s.droneUps[id]) s.droneUps[id] = {}; list(dUps[id]).forEach(function (u) { var m = Number(u.max); if (isFinite(m)) s.droneUps[id][u.id] = m; }); });
          apply(true);
        } })
      ]),
      el('div', { class: 'sub', text: 'Tipp: Speichere vorher einen eigenen Spielstand, falls du sp\u00e4ter ohne Cheats weiterspielen willst.' })
    ]));

    // Erfolge
    var ach = el('input', { type: 'checkbox' }); ach.checked = !!S.blockAch;
    ach.addEventListener('change', function () { S.blockAch = ach.checked; save(); });
    panel.appendChild(section('erfolge', 'Steam-Erfolge', [
      el('label', { class: 'tg' }, [ach, el('span', { text: 'Erfolge sperren, sobald gecheatet wurde (empfohlen)' })]),
      el('div', { class: 'sub', text: used ? 'In dieser Sitzung wurde gecheatet.' : 'Noch nicht gecheatet in dieser Sitzung.' })
    ]));
  }

  function giveTools() {
    var s = game().state, tools = list(get(function () { return api().tools(); }));
    tools.forEach(function (t) {
      if (s.tools.indexOf(t.id) < 0) s.tools.push(t.id);
      if (s.toolsHad && s.toolsHad.indexOf(t.id) < 0) s.toolsHad.push(t.id);
    });
  }
  function giveDrone(id) {
    var s = game().state;
    if (!s.drones) s.drones = [];
    if (s.drones.indexOf(id) < 0) s.drones.push(id);
    if (!s.droneUps) s.droneUps = {};
    if (!s.droneUps[id]) {
      var o = {}; list((api().droneUps() || {})[id]).forEach(function (u) { o[u.id] = 0; });
      s.droneUps[id] = o;
    }
  }

  // ---- laufende Arbeit: Geld halten, Erfolge sperren ----
  var lastTick = 0;
  function tick() {
    var g = game();
    if (!g || !g.state || online(g)) return;
    if (S.inf && g.state.credits < S.infAmount) {
      g.state.credits = S.infAmount; used = true;
      var now = Date.now();
      if (now - lastTick > 2000) { lastTick = now; try { g.refreshHub && g.refreshHub(); } catch (e) {} }
    }
    if (S.blockAch && (used || anyCheatOn()) && g.achievements) g.achievements.held = true;
  }
  setInterval(tick, 250);

  // ---- Auf/Zu mit Entf ----
  function toggle() {
    if (!panel) {
      var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
      panel = el('div', { id: 'nacheat' });
      panel.hidden = true;
      ['mousedown', 'mouseup', 'click', 'wheel', 'pointerdown', 'pointerup', 'contextmenu'].forEach(function (ev) {
        panel.addEventListener(ev, function (e) { e.stopPropagation(); });
      });
      document.body.appendChild(panel);
    }
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) {}
      render();
    }
  }
  window.addEventListener('keydown', function (e) {
    if (e.code !== 'Delete' && e.key !== 'Delete') return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && !(panel && panel.contains(t))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) toggle();
  }, true);
  window.addEventListener('keydown', function (e) {
    if (panel && !panel.hidden && e.code === 'Escape') { panel.hidden = true; e.stopImmediatePropagation(); }
  }, true);
  // Kontostand im offenen Menue aktuell halten
  setInterval(function () { if (panel && !panel.hidden && !panel.contains(document.activeElement)) render(); }, 1500);
})();

'@

function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }

function Find-Asar {
    $c = @()
    $steam = $null
    try { $steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction Stop).SteamPath } catch {}
    if ($steam) {
        $steam = $steam -replace '/', '\'
        $c += (Join-Path $steam 'steamapps\common\No Asteroids\resources\app.asar')
        $vdf = Join-Path $steam 'steamapps\libraryfolders.vdf'
        if (Test-Path $vdf) {
            foreach ($m in [regex]::Matches((Get-Content $vdf -Raw), '"path"\s+"([^"]+)"')) {
                $p = $m.Groups[1].Value -replace '\\\\', '\'
                $c += (Join-Path $p 'steamapps\common\No Asteroids\resources\app.asar')
            }
        }
    }
    $c += 'C:\Program Files (x86)\Steam\steamapps\common\No Asteroids\resources\app.asar'
    foreach ($k in $c) { if (Test-Path -LiteralPath $k) { return $k } }
    Add-Type -AssemblyName System.Windows.Forms
    $dlg = New-Object System.Windows.Forms.OpenFileDialog
    $dlg.Title = 'Bitte app.asar von No Asteroids auswaehlen (Ordner resources)'
    $dlg.Filter = 'app.asar|app.asar|Alle Dateien|*.*'
    if ($dlg.ShowDialog() -eq 'OK') { return $dlg.FileName }
    throw 'Keine app.asar gefunden/ausgewaehlt.'
}

function Json-Read([string]$text) {
    if ($PSVersionTable.PSVersion.Major -ge 6) { return ($text | ConvertFrom-Json -AsHashtable -Depth 1000) }
    Add-Type -AssemblyName System.Web.Extensions
    $s = New-Object System.Web.Script.Serialization.JavaScriptSerializer
    $s.MaxJsonLength = [int]::MaxValue; $s.RecursionLimit = 1000
    return $s.DeserializeObject($text)
}
# Eigener JSON-Schreiber (der eingebaute stolpert ueber PowerShell-Objekthuellen)
function Json-Str([string]$s) {
    if ($s -notmatch '[\\"\x00-\x1f]') { return '"' + $s + '"' }
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.Append('"')
    foreach ($ch in $s.ToCharArray()) {
        $c = [int]$ch
        if ($ch -eq '"') { [void]$sb.Append('\"') }
        elseif ($ch -eq '\') { [void]$sb.Append('\\') }
        elseif ($c -lt 32) { [void]$sb.Append('\u' + $c.ToString('x4')) }
        else { [void]$sb.Append($ch) }
    }
    [void]$sb.Append('"')
    return $sb.ToString()
}
function Json-W($sb, $o) {
    if ($o -is [System.Management.Automation.PSObject]) { $o = $o.psobject.BaseObject }
    if ($null -eq $o) { [void]$sb.Append('null'); return }
    if ($o -is [string]) { [void]$sb.Append((Json-Str $o)); return }
    if ($o -is [bool]) { if ($o) { [void]$sb.Append('true') } else { [void]$sb.Append('false') }; return }
    if ($o -is [System.Collections.IDictionary]) {
        [void]$sb.Append('{'); $first = $true
        foreach ($k in @($o.Keys)) {
            if (-not $first) { [void]$sb.Append(',') }; $first = $false
            [void]$sb.Append((Json-Str ([string]$k))); [void]$sb.Append(':')
            Json-W $sb $o[$k]
        }
        [void]$sb.Append('}'); return
    }
    if ($o -is [System.Collections.IEnumerable]) {
        [void]$sb.Append('['); $first = $true
        foreach ($x in $o) {
            if (-not $first) { [void]$sb.Append(',') }; $first = $false
            Json-W $sb $x
        }
        [void]$sb.Append(']'); return
    }
    if ($o -is [System.IFormattable]) { [void]$sb.Append($o.ToString($null, [System.Globalization.CultureInfo]::InvariantCulture)); return }
    [void]$sb.Append((Json-Str ([string]$o)))
}
function Json-Write($obj) {
    $sb = New-Object System.Text.StringBuilder
    Json-W $sb $obj
    return $sb.ToString()
}

# --- ASAR lesen ---
function Open-Asar([string]$path) {
    $fs = [System.IO.File]::OpenRead($path)
    $br = New-Object System.IO.BinaryReader($fs)
    $first = $br.ReadUInt32()
    if ($first -ne 4) { $br.Close(); throw "Unbekanntes ASAR-Format ($path)" }
    $hsize = $br.ReadUInt32()
    [void]$br.ReadUInt32()
    $jlen = $br.ReadUInt32()
    $json = [System.Text.Encoding]::UTF8.GetString($br.ReadBytes([int]$jlen))
    return @{ fs = $fs; br = $br; json = $json; header = (Json-Read $json); base = [int64]8 + [int64]$hsize; len = $fs.Length }
}
function Asar-Node($a, [string]$rel) {
    $n = $a.header
    foreach ($part in $rel.Split('/')) {
        if (-not $n.ContainsKey('files') -or -not $n['files'].ContainsKey($part)) { return $null }
        $n = $n['files'][$part]
    }
    return $n
}
function Asar-ReadFile($a, $node) {
    $a.fs.Position = $a.base + [int64]$node['offset']
    return $a.br.ReadBytes([int]$node['size'])
}

function Hex([byte[]]$b) { return -join ($b | ForEach-Object { $_.ToString('x2') }) }
function New-Integrity([byte[]]$data) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $bs = 4194304
    $blocks = New-Object System.Collections.ArrayList
    for ($i = 0; $i -lt $data.Length; $i += $bs) {
        $n = [Math]::Min($bs, $data.Length - $i)
        [void]$blocks.Add((Hex $sha.ComputeHash($data, $i, $n)))
    }
    if ($data.Length -eq 0) { [void]$blocks.Add((Hex $sha.ComputeHash([byte[]]@()))) }
    $d = New-Object 'System.Collections.Generic.Dictionary[string,object]'
    $d['algorithm'] = 'SHA256'
    $d['hash'] = (Hex $sha.ComputeHash($data))
    $d['blockSize'] = $bs
    $d['blocks'] = [object[]]$blocks.ToArray()
    return $d
}

# --- Spielcode anpassen ---
function Patch-Js([string]$js) {
    $api = [ordered]@{
        skills    = 'buySkill\(e,t\)\{let n=([\w$]+)\.find\('
        toolUps   = 'buyToolUp\(e,t\)\{let n=([\w$]+)\.find\('
        chargeUps = 'buyChargeUp\(e,t\)\{let n=([\w$]+)\[e\]'
        gunUps    = 'buyGunUp\(e,t\)\{let n=([\w$]+)\[e\]'
        droneUps  = 'buyDroneUp\(e,t,n\)\{let r=this\.state,i=([\w$]+)\[e\]'
        drones    = 'buyDrone\(e\)\{let t=this\.state;[\w$]+\(([\w$]+)\[e\]'
        tools     = 'sellTool\(e\)\{let t=([\w$]+)\.find\('
        mats      = 'sellAll\(\)\{this\.sellCargo\(\[\.\.\.([\w$]+)\.map\('
        matName   = '[,;]([\w$]+)=e=>[\w$]+\.get\(e\)\?\.\(\)\?\?[\w$]+\(`mat\.'
    }
    $parts = @()
    foreach ($k in $api.Keys) {
        $m = [regex]::Match($js, $api[$k])
        if ($m.Success) {
            $v = $m.Groups[1].Value
            if ($k -eq 'matName') { $parts += "matName:t=>$v(t)" } else { $parts += "$k`:()=>$v" }
        } else {
            Say "  Hinweis: '$k' nicht gefunden (dieser Menue-Teil fehlt dann)." 'Yellow'
            $parts += "$k`:()=>null"
        }
    }
    $apiJs = '{' + ($parts -join ',') + '}'

    # 1) Spielobjekt bekannt machen (Pflicht)
    $re = [regex]'([\w$]+)=class\{ctx;phase=`boot`;state;'
    $m = $re.Match($js)
    if (-not $m.Success) { throw 'Spielobjekt nicht gefunden - das Spiel wurde wohl stark veraendert. Bitte Claude Bescheid geben.' }
    $rep = $m.Groups[1].Value + '=class{__naHook=(globalThis.__naGame=this,globalThis.__naApi=' + $apiJs + ',0);ctx;phase=`boot`;state;'
    $js = $js.Substring(0, $m.Index) + $rep + $js.Substring($m.Index + $m.Length)

    # 2) Gratis kaufen
    $re = [regex]'spend\(e,t=!0\)\{(?=let n=this\.otherActing;)'
    $m = $re.Match($js)
    if ($m.Success) {
        $js = $js.Substring(0, $m.Index) + 'spend(e,t=!0){if(globalThis.__naFree&&globalThis.__naFree(this))return!0;' + $js.Substring($m.Index + $m.Length)
    } else { Say "  Hinweis: Kauf-Funktion nicht gefunden ('Gratis kaufen' geht dann nicht)." 'Yellow' }

    # 3) Erzpreise
    $re = [regex]'function ([\w$]+)\(e,t\)\{return Math\.round\(([\w$]+)\[t\]\*([\w$]+)\(e,t\)\)\}'
    $m = $re.Match($js)
    if ($m.Success) {
        $g = $m.Groups
        $rep = 'function ' + $g[1].Value + '(e,t){return Math.round(' + $g[2].Value + '[t]*' + $g[3].Value + '(e,t)*(globalThis.__naMul?globalThis.__naMul(t):1))}'
        $js = $js.Substring(0, $m.Index) + $rep + $js.Substring($m.Index + $m.Length)
    } else { Say "  Hinweis: Preis-Funktion nicht gefunden (Metallpreise gehen dann nicht)." 'Yellow' }
    return $js
}

function Patch-Html([string]$html) {
    $tag = "<script>/* NA-CHEAT */`n" + $CHEAT_JS + "`n</script>"
    $i = $html.IndexOf('<head>', [StringComparison]::OrdinalIgnoreCase)
    if ($i -ge 0) { $i += 6 } else { $i = $html.IndexOf('<script', [StringComparison]::OrdinalIgnoreCase) }
    if ($i -lt 0) { throw 'index.html hat ein unbekanntes Format.' }
    return $html.Substring(0, $i) + "`n" + $tag + "`n" + $html.Substring($i)
}

# --- Electron-Fuse (Integritaetspruefung) ---
function Get-FusePos([string]$exe) {
    $sent = [System.Text.Encoding]::ASCII.GetBytes('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX')
    $latin = [System.Text.Encoding]::GetEncoding(28591)
    $sentStr = $latin.GetString($sent)
    $fs = [System.IO.File]::OpenRead($exe)
    try {
        $chunk = 16MB; $buf = New-Object byte[] ($chunk + 64); $pos = [int64]0
        while ($pos -lt $fs.Length) {
            $fs.Position = $pos
            $n = $fs.Read($buf, 0, $buf.Length)
            if ($n -le 0) { break }
            $i = $latin.GetString($buf, 0, $n).IndexOf($sentStr, [StringComparison]::Ordinal)
            if ($i -ge 0) {
                $at = $pos + $i + $sent.Length
                $fs.Position = $at
                $hdr = New-Object byte[] 2; [void]$fs.Read($hdr, 0, 2)
                $cnt = [int]$hdr[1]
                $f = New-Object byte[] $cnt; [void]$fs.Read($f, 0, $cnt)
                return @{ fusesAt = $at + 2; fuses = $f }
            }
            $pos += $chunk
        }
    } finally { $fs.Close() }
    return $null
}

function Install {
    $asar = Find-Asar
    $dir = Split-Path $asar -Parent
    $backup = Join-Path $dir 'app.asar.original'
    $exe = Join-Path (Split-Path $dir -Parent) 'No Asteroids.exe'
    Say "Spiel gefunden: $asar" 'Cyan'

    # Ist die aktuelle Datei schon gepatcht?
    $cur = Open-Asar $asar
    $htmlNode = Asar-Node $cur 'build/web/index.html'
    if (-not $htmlNode) { $cur.br.Close(); throw 'build/web/index.html nicht in app.asar gefunden.' }
    $curHtml = [System.Text.Encoding]::UTF8.GetString((Asar-ReadFile $cur $htmlNode))
    $cur.br.Close()
    if ($curHtml.Contains('NA-CHEAT')) {
        if (-not (Test-Path -LiteralPath $backup)) { throw 'Schon gepatcht, aber kein Backup da. Bitte in Steam "Dateien auf Fehler pruefen" und nochmal starten.' }
        Say 'Ist schon gepatcht - baue neu aus dem Backup.' 'Yellow'
    } else {
        Say 'Lege Backup an (app.asar.original) ...'
        Copy-Item -LiteralPath $asar -Destination $backup -Force
    }

    $src = Open-Asar $backup
    try {
        $hn = Asar-Node $src 'build/web/index.html'
        $html = [System.Text.Encoding]::UTF8.GetString((Asar-ReadFile $src $hn))
        $mm = [regex]::Match($html, 'src="/?assets/(index-[^"/]+\.js)"')
        if (-not $mm.Success) { throw 'Haupt-Skript in index.html nicht gefunden.' }
        $jsName = $mm.Groups[1].Value
        $jn = Asar-Node $src ('build/web/assets/' + $jsName)
        if (-not $jn) { throw "build/web/assets/$jsName fehlt." }
        Say "Passe Spielcode an ($jsName) ..."
        $js = [System.Text.Encoding]::UTF8.GetString((Asar-ReadFile $src $jn))
        $utf8 = New-Object System.Text.UTF8Encoding($false)
        $newJs = $utf8.GetBytes((Patch-Js $js))
        $newHtml = $utf8.GetBytes((Patch-Html $html))

        # Neue Dateien hinten anhaengen, alles andere bleibt an seinem Platz
        $dataLen = $src.len - $src.base
        $hn['offset'] = [string]$dataLen
        $hn['size'] = $newHtml.Length
        if ($hn.ContainsKey('integrity')) { $hn['integrity'] = New-Integrity $newHtml }
        $jn['offset'] = [string]($dataLen + $newHtml.Length)
        $jn['size'] = $newJs.Length
        if ($jn.ContainsKey('integrity')) { $jn['integrity'] = New-Integrity $newJs }

        $hjson = $utf8.GetBytes((Json-Write $src.header))
        $pad = (4 - ($hjson.Length % 4)) % 4
        $payload = 4 + $hjson.Length + $pad
        $tmp = "$asar.neu"
        $out = [System.IO.File]::Create($tmp)
        try {
            $bw = New-Object System.IO.BinaryWriter($out)
            $bw.Write([uint32]4); $bw.Write([uint32](4 + $payload))
            $bw.Write([uint32]$payload); $bw.Write([uint32]$hjson.Length); $bw.Write($hjson)
            if ($pad) { $bw.Write((New-Object byte[] $pad)) }
            $bw.Flush()
            Say 'Schreibe neue app.asar (dauert kurz) ...'
            $src.fs.Position = $src.base
            $src.fs.CopyTo($out, 4MB)
            $out.Write($newHtml, 0, $newHtml.Length)
            $out.Write($newJs, 0, $newJs.Length)
        } finally { $out.Close() }
    } finally { $src.br.Close() }
    Remove-Item -LiteralPath $asar -Force
    Move-Item -LiteralPath $tmp -Destination $asar

    # Electron-Integritaetspruefung? Dann abschalten (sonst startet das Spiel nicht)
    if (Test-Path -LiteralPath $exe) {
        $fz = Get-FusePos $exe
        if ($fz -and $fz.fuses.Length -gt 4 -and $fz.fuses[4] -eq 0x31) {
            Say 'Integritaetspruefung der Spieldateien ist an - schalte sie fuer die Mod ab ...' 'Yellow'
            $exeBak = "$exe.original"
            if (-not (Test-Path -LiteralPath $exeBak)) { Copy-Item -LiteralPath $exe -Destination $exeBak }
            $fs = [System.IO.File]::Open($exe, 'Open', 'ReadWrite')
            try { $fs.Position = $fz.fusesAt + 4; $fs.WriteByte(0x30) } finally { $fs.Close() }
        } elseif (-not $fz) {
            Say 'Hinweis: Electron-Schalter in der .exe nicht gefunden (meist egal).' 'DarkGray'
        }
    }
    Say ''
    Say 'FERTIG! Starte No Asteroids ueber Steam und druecke im Spiel Entf.' 'Green'
    Say 'Nach einem Spiel-Update einfach dieses Skript nochmal ausfuehren.' 'Green'
}

function Uninstall {
    $asar = Find-Asar
    $dir = Split-Path $asar -Parent
    $backup = Join-Path $dir 'app.asar.original'
    $exe = Join-Path (Split-Path $dir -Parent) 'No Asteroids.exe'
    if (Test-Path -LiteralPath $backup) {
        Copy-Item -LiteralPath $backup -Destination $asar -Force
        Remove-Item -LiteralPath $backup -Force
        Say 'app.asar wiederhergestellt.' 'Green'
    } else { Say 'Kein Backup gefunden - in Steam "Dateien auf Fehler pruefen" stellt alles wieder her.' 'Yellow' }
    if (Test-Path -LiteralPath "$exe.original") {
        Copy-Item -LiteralPath "$exe.original" -Destination $exe -Force
        Remove-Item -LiteralPath "$exe.original" -Force
        Say 'No Asteroids.exe wiederhergestellt.' 'Green'
    }
}

try {
    Say "No Asteroids Cheat-Menue $NA_VERSION (nur Solo/Offline)" 'Cyan'
    if (Get-Process -Name 'No Asteroids' -ErrorAction SilentlyContinue) {
        Say 'Bitte No Asteroids zuerst beenden und das Skript dann nochmal starten.' 'Red'
    } else {
        $w = Read-Host '1 = installieren, 2 = entfernen'
        if ($w -eq '2') { Uninstall } elseif ($w -eq '1') { Install } else { Say 'Abgebrochen.' }
    }
} catch {
    Say ''
    Say "Fehler: $($_.Exception.Message)" 'Red'
    Say 'Bitte einen Screenshot davon an Claude schicken. Dein Spiel ist nicht kaputt - im Zweifel in Steam "Dateien auf Fehler pruefen".' 'Yellow'
}
