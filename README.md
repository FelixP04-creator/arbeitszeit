# Stundenklar

[![Live](https://img.shields.io/badge/live-arbeitszeit-592100?style=flat-square)](https://felixp04-creator.github.io/arbeitszeit/)
[![PWA](https://img.shields.io/badge/PWA-installierbar-5A0FC8?style=flat-square)](#)
[![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](#)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](#)

Persönlicher Arbeitszeit-, Lohn- und Trinkgeld-Tracker für den Minijob. Läuft als
installierbare Web-App (PWA) komplett im Browser, speichert lokal in IndexedDB und
schreibt Schichten auf Wunsch in den Google Kalender.

**Live:** https://felixp04-creator.github.io/arbeitszeit/

| Hell | Dunkel |
| :---: | :---: |
| ![Dashboard im Hellmodus](docs/dashboard.png) | ![Dashboard im Dunkelmodus](docs/dashboard-dark.png) |

## Funktionen

- **Erfassen:** Live-Timer mit Start/Stop und Pause oder manuelles Formular mit
  Datum, Beginn, Ende und Pause. Stundensatz über die Buttons (14 € / 15 €) oder
  frei eintippen, Trinkgeld und Notiz pro Schicht.
- **Verlauf:** Jahresdiagramm mit Monatsgrenze, Monatsfilter, Einträge bearbeiten
  und löschen, CSV-Export für Excel, Stundenzettel zum Drucken.
- **Bilanz:** Monatssumme inkl. Aufteilung Lohn/Trinkgeld, Auslastung der
  Minijob-Grenze, Reststunden, Hochrechnung, Jahreslohn, Gesamtbilanz.
- **Google Kalender:** OAuth über Google Identity Services, Scope
  `calendar.events`. Jeder Eintrag wird als Termin angelegt, Änderungen werden
  nachgezogen, Löschungen entfernen den Termin. Offline-Änderungen landen in
  einer Warteschlange und werden beim nächsten Verbinden nachgeholt.
- **PWA:** Installation auf Android und iPhone, Offline-Betrieb, Hell-/Dunkelmodus.

## Lokal starten

```bash
npm install
npm run dev          # http://localhost:5173
```

Weitere Befehle:

```bash
npm test             # Rechenlogik (Vitest)
npm run test:ui      # Production-Build + Browser-Durchlauf, Screenshots in shots/
npm run build        # Typecheck + Production-Build nach dist/
npm run deploy       # Build nach gh-pages pushen
```

Voraussetzungen: Node 20+, npm, für `test:ui` ein installiertes Google Chrome.

## Google Kalender einrichten

Die App braucht eine OAuth-Client-ID aus deinem eigenen Google-Cloud-Projekt.
Die ID ist öffentlich und wird in der App gespeichert – kein Secret nötig.

1. [console.cloud.google.com](https://console.cloud.google.com/) öffnen und ein
   Projekt anlegen (z. B. „Stundenklar").
2. **APIs & Dienste → Bibliothek → Google Calendar API** aktivieren.
3. **OAuth-Zustimmungsbildschirm** ausfüllen: Typ „Extern", App-Name
   „Stundenklar", Support-E-Mail eintragen. Unter **Testnutzer** deine eigene
   Google-Adresse hinzufügen. (Im Testmodus bleibt die Anmeldung auf diese
   Adressen beschränkt.)
4. **APIs & Dienste → Anmeldedaten → Anmeldedaten erstellen → OAuth-Client-ID**,
   Typ **Webanwendung**. Autorisierte JavaScript-Ursprünge:
   - `https://felixp04-creator.github.io`
   - `http://localhost:5173` (nur für lokale Entwicklung)
5. Client-ID kopieren (`…apps.googleusercontent.com`) und in der App unter
   **Setup → Google Kalender** einfügen, speichern, dann **Mit Google verbinden**.

Alternativ beim Build vorbelegen, damit die ID auf jedem Gerät schon drinsteht:

```bash
# .env.local (wird nicht eingecheckt)
VITE_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
```

Der Access-Token liegt nur im `sessionStorage` und läuft nach etwa einer Stunde
ab. Danach in der App erneut verbinden; nicht synchronisierte Einträge werden
beim nächsten erfolgreichen Verbinden nachgeholt.

## Deployment

Der Production-Build nutzt den Basis-Pfad `/arbeitszeit/` (GitHub-Pages-
Projektsite). `npm run deploy` baut die App und force-pusht `dist/` auf den
Branch `gh-pages`. GitHub Pages muss einmalig auf **Deploy from a branch →
gh-pages → / (root)** gestellt werden.

Wichtig: Wird das Repository umbenannt, muss `base` in `vite.config.ts` und die
OAuth-Origin mit angepasst werden.

## Daten und Backup

Alle Einträge und Einstellungen liegen in IndexedDB (`stundenklar`) auf dem
jeweiligen Gerät. Es gibt keinen Server und kein Konto. **Setup → Backup**
exportiert eine JSON-Datei, **Import** spielt sie zurück; „Alle Einträge
löschen" entfernt nur die Einträge, nicht die Einstellungen. Ein Gerätewechsel
funktioniert über Export/Import.

## Rechenlogik

- Dauer = Ende − Beginn − Pause; Schichten über Mitternacht werden unterstützt.
- Lohn wird in Cent gerechnet, gerundet wird erst bei der Anzeige
  (Einstellung: 0 / 5 / 15 Minuten).
- Die Monatsgrenze bezieht sich auf den **Lohn ohne Trinkgeld**.
- CSV: Semikolon, deutsches Dezimalkomma, BOM – öffnet direkt in Excel.
