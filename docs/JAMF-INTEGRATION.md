# Jamf-School-Identität

Die App liest die verwaltete Identität **bei jedem App-Start** erneut aus der aktuellen Webclip-URL. Zusätzlich wird die Identität erneut geprüft, wenn die App aus dem Hintergrund sichtbar wird.

Nach dem erfolgreichen Einlesen werden die Schülerparameter per `history.replaceState()` aus der aktuellen Browser-URL entfernt, damit keine personenbezogenen Daten in der Adresszeile oder Browser-Historie verbleiben.

Für den Webclip werden diese Jamf-School-Variablen verwendet:

- `%UserId%` → stabile Schüler-ID
- `%FirstName%` → Vorname
- `%LastName%` → Nachname
- `%DeviceGroups%` → Gerätegruppen des iPads
- `%UserGroups%` → Benutzergruppen des Schülers

## Webclip-URL (empfohlen: URL-Fragment `#...`)

Verwende aus Datenschutzgründen das **URL-Fragment (`#`)** statt eines Query-Strings (`?`). Fragment-Daten werden vom Browser nicht an GitHub Pages oder Zwischen-Proxys übertragen und tauchen nicht in Server-Logs auf:

```text
https://abi15punkte.github.io/Einmaleins/#studentId=%UserId%&firstName=%FirstName%&lastName=%LastName%&deviceGroups=%DeviceGroups%&userGroups=%UserGroups%
```

*(Die App unterstützt aus Kompatibilitätsgründen weiterhin `?`-Query-Parameter, bevorzugt aber immer `#`-Fragment-Daten.)*

## Erkennung einer Klassenänderung

Beim Start liest die App die URL erneut. Bei konkurrierenden Angaben gilt:

1. `%UserGroups%` mit `M1`–`M16` bzw. `Lehrer`
2. `%DeviceGroups%` mit `M1`–`M16` bzw. `Lehrer`
3. expliziter `className`-/`class`-Parameter

Damit kann eine aktuelle Benutzerklassenzuordnung eine veraltete Geräteklassenzuordnung überstimmen.

## Wichtige technische Grenze

Webclips werden in Jamf School über ein Konfigurationsprofil verteilt. Wenn Jamf auf dem iPad weiterhin eine alte, bereits eingesetzte Webclip-URL mit alten Werten hinterlegt hat, sieht die App beim nächsten Start ebenfalls diese alten Werte, bis das Profil über Jamf School neu ausgerollt wurde.
