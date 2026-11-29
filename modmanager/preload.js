'use strict';
// Die einzige Brücke zwischen Oberfläche und System. Nur diese Funktionen kann die Oberfläche benutzen.
const { contextBridge, ipcRenderer } = require('electron');

const rufe = (kanal) => (...args) => ipcRenderer.invoke(kanal, ...args);

contextBridge.exposeInMainWorld('awd', {
  zustand: rufe('zustand'),
  katalogLaden: rufe('katalog:laden'),
  spieleErkennen: rufe('spiele:erkennen'),
  ordnerWaehlen: rufe('spiel:ordner-waehlen'),
  ordnerZuruecksetzen: rufe('spiel:ordner-zuruecksetzen'),
  ordnerOeffnen: rufe('spiel:ordner-oeffnen'),
  spielStarten: rufe('spiel:starten'),
  installieren: rufe('mod:installieren'),
  deinstallieren: rufe('mod:deinstallieren'),
  modStarten: rufe('mod:starten'),
  werkzeugOrdner: rufe('mod:werkzeugordner'),
  linkOeffnen: rufe('link:oeffnen'),
  admin: {
    einrichten: rufe('admin:einrichten'),
    anmelden: rufe('admin:anmelden'),
    abmelden: rufe('admin:abmelden'),
    zuruecksetzen: rufe('admin:zuruecksetzen'),
    dateienWaehlen: rufe('admin:dateien-waehlen'),
    veroeffentlichen: rufe('admin:veroeffentlichen'),
    verstecken: rufe('admin:verstecken'),
    bearbeiten: rufe('admin:bearbeiten'),
    loeschen: rufe('admin:loeschen'),
    spielSpeichern: rufe('admin:spiel-speichern'),
    spielLoeschen: rufe('admin:spiel-loeschen'),
    katalogDirekt: rufe('admin:katalog-direkt'),
  },
  beiFortschritt: (fn) => { const h = (_e, d) => fn(d); ipcRenderer.on('fortschritt', h); return () => ipcRenderer.removeListener('fortschritt', h); },
});
