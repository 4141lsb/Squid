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

