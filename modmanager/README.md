# AIs Wet Dream – Mod-Manager

Ein Mod-Manager wie Vortex, aber mit eigenem Katalog: **nur der Admin lädt hoch, alle anderen können Mods sehen und
mit einem Klick installieren.** Unterstützt Mods, Cheat-Menüs (nur Einzelspieler), Mehrspieler-Erweiterungen,
Mod-Loader und Werkzeuge – als ZIP, EXE, DLL, PAK usw.

## So funktioniert es

```
Admin (du) ──Upload in der App──▶ GitHub-Repo „GermanClaude/AIs-Wet-Dream-Mods“
                                     ├─ katalog.json   (Liste aller Spiele + Mods)
                                     └─ Releases       (die eigentlichen Dateien, bis 2 GB pro Datei)
Nutzer ◀──liest katalog.json, lädt Dateien, prüft SHA-256, installiert──┘
```

- **Kein eigener Server, keine Kosten.** GitHub hostet alles.
- **Kein Injecten.** Die App kopiert Dateien an die richtige Stelle (wie Vortex). Mod-Loader wie UE4SS, BepInEx oder
  SKSE sind selbst ganz normale Mods im Katalog und werden als Abhängigkeit automatisch mitinstalliert.
- **Sauber deinstallieren:** Die App merkt sich jede Datei, sichert überschriebene Originale und legt sie beim
  Deinstallieren zurück. Der Spielordner ist danach wieder genau wie vorher (wird im Test geprüft).
- **Sicherheit:** Jede Datei wird per SHA-256 geprüft. ZIP-Einträge mit `../` werden blockiert. Downloads nur von
  GitHub. Programme (.exe) landen im App-Ordner, nicht im Spiel, und starten nur nach Klick.
- **Spiele-Erkennung:** Steam (alle Bibliotheken), Epic und GOG. Sonst den Spielordner von Hand wählen.

## Admin einrichten (einmalig)

1. Auf GitHub das Repo **`AIs-Wet-Dream-Mods`** anlegen – **öffentlich** (sonst können andere nichts laden), leer reicht.
2. Ein **Fine-grained Token** erstellen: <https://github.com/settings/personal-access-tokens/new>
   - Repository access: *Only select repositories* → `AIs-Wet-Dream-Mods`
   - Permissions → Repository → **Contents: Read and write**
3. In der App: **Admin** → Token einfügen → eigenes Admin-Passwort wählen (mind. 10 Zeichen).

Danach meldest du dich nur noch mit dem Passwort an.

**Warum nicht einfach ein Passwort in der App?** Weil man jede .exe auseinandernehmen kann. Ein eingebautes Passwort
(oder ein eingebauter Schlüssel) wäre in Minuten gefunden – und dann könnte jeder Schadsoftware an alle Nutzer
verteilen. Deshalb steckt in der App gar kein Geheimnis: Die Schreibrechte prüft GitHub, und dein Token liegt nur
verschlüsselt (scrypt + AES-256-GCM) auf deinem PC. Ein Fremder kann jedes Passwort eingeben – ohne dein Token passiert nichts.

**Schütze deinen GitHub-Account mit Zwei-Faktor-Anmeldung.** Wer deinen Account übernimmt, kann allen Nutzern
Dateien unterschieben. Das ist das größte Risiko des ganzen Systems.

## Mod hochladen

Admin → **Mod hochladen**: Spiel wählen, Name, Version, Kategorie, Beschreibung, Dateien. Pro Datei:

| Art | Was passiert beim Installieren |
|---|---|
| ZIP entpacken | Inhalt wird in das Ziel entpackt (optional: obersten Ordner weglassen) |
| Datei kopieren | Datei (DLL, PAK, ESP …) wird ins Ziel kopiert |
| Programm (.exe) | Landet im App-Ordner; Start-Knopf in der App, oder 1× nach der Installation ausführen |

**Ziele** sind Unterordner im Spielordner, die im Spiel-Profil stehen, z. B. bei Hogwarts Legacy `@win64`,
`@ue4ss-mods`, `@paks`. Neue Spiele und Ziele legst du unter Admin → **Spiele** an – die Nutzer sehen sie sofort.

Neue Version: Admin → Mods verwalten → **Neue Version**. Nutzer sehen dann „Update“.

## Regeln (bitte einhalten)

- **Cheat-Menüs nur für den Einzelspieler.** Die App erzwingt beim Upload den Haken „Nur Einzelspieler“. Nichts für
  Online-Spiele oder Spiele mit Anti-Cheat – das schadet anderen Spielern und bringt deine Nutzer in Bann-Gefahr.
- **Keine Spieldateien verteilen** und fremde Mods nur mit Erlaubnis des Autors hochladen (Lizenz beachten, z. B. UE4SS: MIT).
- **Erst selbst testen, dann veröffentlichen.** Auch was Nova oder Claude geschrieben haben.

## Katalog-Format (für Nova)

`katalog.json` im Zweig `main` des Mod-Repos. Die App schreibt sie selbst – Nova kann aber auch direkt Einträge
erzeugen (Dateien als Release-Assets hochladen, dann den Eintrag ergänzen).

```json
{
  "format": 1,
  "name": "AIs Wet Dream",
  "aktualisiert": "2026-11-29T10:00:00.000Z",
  "manager": { "version": "0.2.0", "download": "https://github.com/GermanClaude/AIs-Wet-Dream-Mods/releases/latest" },
  "spiele": [
    { "id": "bellwright", "name": "Bellwright", "steam": 1812450, "ordner": ["Bellwright"],
      "ziele": { "win64": "Bellwright/Binaries/Win64" }, "hinweis": "Cheats nur alleine." }
  ],
  "mods": [
    {
      "id": "hogwarts-legacy/zauberer-menue",
      "spiel": "hogwarts-legacy",
      "name": "Zauberer-Menü",
      "version": "1.2.0",
      "kategorie": "cheat",
      "beschreibung": "Cheat-Menü mit F6 …",
      "autor": "GermanClaude",
      "nurEinzelspieler": true,
      "abhaengigkeiten": ["hogwarts-legacy/ue4ss"],
      "bild": null,
      "veroeffentlicht": "2026-11-29T10:00:00.000Z",
      "release": { "id": 123, "tag": "mod--hogwarts-legacy--zauberer-menue--v1.2.0" },
      "dateien": [
        { "name": "Zauberer-Menue.zip", "art": "zip", "ziel": "@ue4ss-mods", "ersteEbeneUeberspringen": false,
          "groesse": 162, "sha256": "<64 Hex-Zeichen>",
          "url": "https://github.com/GermanClaude/AIs-Wet-Dream-Mods/releases/download/<tag>/Zauberer-Menue.zip" }
      ]
    }
  ]
}
```

- `kategorie`: `mod`, `cheat`, `multiplayer`, `loader`, `werkzeug`, `grafik`
- `art`: `zip`, `datei`, `exe` · `ausfuehren` (nur exe): `starter`, `einmal`, `nie`
- `ziel`: `@spiel` (Spielordner), `@werkzeuge` (App-Ordner), `@<zielname>` aus dem Spiel-Profil oder ein relativer Pfad
- Mod-Releases immer mit `make_latest: false` anlegen.

## Entwickeln

```bash
cd modmanager
npm install
npm test                                  # 25 End-to-End-Tests gegen einen nachgebauten GitHub-Server
npm start                                 # App starten (echter Katalog)
node test/mock-github.js                  # Test-Server; die ausgegebenen AWD_*-Variablen setzen, dann npm start
npm run dist:win                          # Windows-Installer + portable .exe nach dist/
```

Die `AWD_*`-Umgebungsvariablen wirken nur in der Entwickler-Fassung, nie in der gepackten .exe.
Die Windows-.exe baut auch GitHub Actions („Mod-Manager bauen“) bei jeder Änderung in `modmanager/`.
