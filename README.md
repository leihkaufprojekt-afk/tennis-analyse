# Tennis-Analyse

Web-App (PWA) fürs iPhone: Videos Bild für Bild ansehen, im Standbild einzeichnen
und das Ganze per iPhone-Bildschirmaufnahme an Kunden schicken.
Videos bleiben auf dem Gerät – es wird nichts hochgeladen.

## Bedienung

| Was | Wie |
|---|---|
| Video laden | „Spieler laden“ → aus Fotos oder Dateien wählen |
| Stoppen | Play/Pause-Knopf oder einfach aufs laufende Video tippen |
| Bild für Bild | ⏮ / ⏭ – gedrückt halten = mehrere Bilder |
| Geschwindigkeit | 0,25× · 0,5× · 0,75× · 1× |
| Rückwärts abspielen | ◀-Knopf links neben Play – läuft in der gewählten Geschwindigkeit rückwärts (am flüssigsten bei 0,25×) |
| Zoomen | 2 Finger auseinander/zusammen = vergrößern/verkleinern, 2 Finger verschieben = Ausschnitt bewegen. Jedes Video einzeln. „1:1“ setzt zurück. |
| Werkzeug wählen | 6 Knöpfe: Kreis, Linie, Kreuz – jeweils in Rot (obere Reihe) und Grün (untere Reihe). Kreise sind immer hohl. |
| Zeichnen (im Standbild) | Kreis: von der Mitte nach außen ziehen · Linie: ziehen · Kreuz: tippen (oder ziehen für Größe) |
| Löschen | „Rückgängig“, „Alles löschen“ – **beim Drücken auf Play wird automatisch gelöscht** |
| fps | Wird beim Abspielen automatisch erkannt. Antippen schaltet manuell um (24/25/30/50/60/120/240) |

### Vergleich mit Profi
1. „Spieler laden“ und zusätzlich „Profi laden“.
2. Die App stellt beide Videos automatisch **nebeneinander** (Hochkant-Videos) oder
   **untereinander** (Quer-Videos). „Ansicht“ schaltet um: Auto → Nebeneinander → Untereinander.
3. Das bediente Video hat einen dünnen blauen Rahmen. Auf ein Video tippen = es wird bedient.
4. Beide Videos einzeln auf den gleichen Moment stellen (z. B. Treffpunkt), dann **„Koppeln“**:
   Play, Zeitlupe, Bild für Bild und Zeitleiste steuern jetzt beide gemeinsam.
   Nochmal tippen = entkoppeln.
5. **„Spiegeln“** dreht das gewählte Video seitenverkehrt (z. B. Linkshänder vs. Rechtshänder).
6. **✕** entfernt das Profi-Video wieder.

Hinweise: Das Profi-Video läuft immer ohne Ton (iOS spielt nur ein Video mit Ton).
Haben die Videos unterschiedliche Bildraten, ist die Kopplung zeitgenau, aber nicht immer bildgenau.

### Aufnahme-Modus
Reduzierte Ansicht für die iPhone-Bildschirmaufnahme: Video groß, daneben (Querformat)
bzw. darunter (Hochformat) eine schmale Leiste – nie über dem Bild. Die Leiste enthält:
Bild zurück/vor, Rückwärts, Play/Pause, Rückgängig, Alles löschen, „Ende“, „1:1“ (Zoom zurück) und die 6 Werkzeuge
(rot und grün, das gewählte ist umrandet).

Zusätzliche Fingergesten auf dem Video:
- 1 Finger: zeichnen bzw. Video anhalten
- 2 Finger tippen: Play / Pause
- 2 Finger auseinander/zusammen/verschieben: zoomen und Ausschnitt bewegen
- 2 Finger ca. 1 Sekunde halten: Aufnahme-Modus beenden

Die App nimmt selbst nichts auf. Aufgenommen wird mit der Bildschirmaufnahme des iPhones
(Kontrollzentrum); das Video landet in der Fotos-App.

### Tipp fürs iPhone
In Safari: Teilen → „Zum Home-Bildschirm“. Dann startet die App ohne Safari-Leisten
und nutzt im Querformat den ganzen Bildschirm.

## Technik
Reines HTML/CSS/JavaScript ohne Build-Schritt. Gehostet über GitHub Pages.
Dateien: `index.html`, `style.css`, `app.js`, `sw.js` (Offline), `manifest.webmanifest`.
