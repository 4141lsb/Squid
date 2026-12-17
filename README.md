# Squid

Statische Web-Anwendung – kein Build-Schritt, keine Abhängigkeiten.

## Lokal starten

```bash
python3 -m http.server 8000
# → http://localhost:8000
```

Alternativ: `npx serve .` oder `index.html` direkt im Browser öffnen.

## Echtes GPS

Der Button **GPS** (oben links auf der Karte) koppelt den Agenten an die echte
Position des Geräts (`navigator.geolocation`). Dafür braucht der Browser eine
sichere Umgebung: HTTPS **oder** `localhost` – per `file://` oder über das
Heimnetz per HTTP bleibt nur die Klick-Simulation. Bei aktivem GPS bricht der
10-Sekunden-Signal-Scan ab, sobald man sich real mehr als die POI-Annahme-Radius
(~45 m) vom Scan-Ort entfernt.

**Datenschutz-Hinweis (Tile-Leak):** Bei aktivem GPS repräsentieren die
angeforderten Kartekacheln von `basemaps.cartocdn.com` (CARTO, USA) die reale
Aufenthaltsposition – daraus lässt sich ein Bewegungsprofil ableiten. Das ist
ein bewusst akzeptierter Demo-Zustand (Audit-Befund BH-01, Squid PR #1). Für
den Produktivbetrieb gilt: eigener, in der EU betriebener Tile-Dienst oder
Tile-Proxy (Karten-Entscheidung F8), Consent-Flow vor dem ersten GPS-Fix und
keine Weitergabe von Rohpositionen an US-Drittanbieter.


