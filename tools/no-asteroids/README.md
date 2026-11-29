# No Asteroids – Cheat-Menü (nur Solo/Offline)

Privates Mod-Werkzeug für das Steam-Spiel *No Asteroids*. Enthält **keinen** Spielcode –
der Patcher baut das Menü lokal in die eigene Installation ein (mit Backup).

**Installieren / Entfernen** (Windows PowerShell, Spiel vorher schließen):

```powershell
irm https://raw.githubusercontent.com/GermanClaude/FreeGames-Website/claude/serene-carson-8rne3a/tools/no-asteroids/NoAsteroids-Cheat.ps1 | iex
```

Dann `1` = installieren, `2` = entfernen. Im Spiel: **Entf** öffnet das Menü.

- Geld setzen / +10k / +1 Mio / +100 Mio, „Unendlich Geld“, „Gratis kaufen“
- Metallpreise pro Erz von −100 % bis +1000 %
- Fähigkeiten (Glück, Ladung …), Werkzeug-Upgrades (Schlagkraft, Tempo, Radius), Geschütze, Ladungen, Drohnen
- Alles freischalten
- Sobald eine Koop-Lobby offen ist, ist alles gesperrt und wirkt nicht
- Steam-Erfolge werden nach dem Cheaten gesperrt (abschaltbar)

Nach einem Spiel-Update das Skript einfach nochmal ausführen.

`nacheat.js` ist der lesbare Quelltext des Menüs (im Patcher ASCII-escaped eingebettet).
