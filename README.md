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

### Vergleich mit Profi
1. „Spieler laden“ und zusätzlich „Profi laden“.
2. Die App stellt beide Videos automatisch **nebeneinander** (Hochkant-Videos) oder
   **untereinander** (Quer-Videos). „Ansicht“ schaltet um: Auto → Nebeneinander → Untereinander.
3. Sobald beide geladen sind, ist **„✓ Beide“** an: beide Videos sind blau umrandet und
   Play, Rückwärts, Zeitlupe, Bild für Bild und Zeitleiste steuern beide gleichzeitig.
4. Ein Video einzeln verschieben (z. B. beide auf den Treffpunkt bringen): „Beide“ aus,
   Video antippen (blauer Rahmen) und einstellen, dann „Beide“ wieder an –
   ab dann laufen sie mit genau diesem Abstand gemeinsam.
5. **„Spiegeln“** dreht das gewählte Video seitenverkehrt (z. B. Linkshänder vs. Rechtshänder).
6. **✕** entfernt das Profi-Video wieder.

Hinweise: Das Profi-Video läuft immer ohne Ton (iOS spielt nur ein Video mit Ton).
Haben die Videos unterschiedliche Bildraten, ist die Kopplung zeitgenau, aber nicht immer bildgenau.

### Fingergesten auf dem Video
- 1 Finger: zeichnen bzw. Video anhalten
- 2 Finger tippen: Play / Pause
- 2 Finger auseinander/zusammen/verschieben: zoomen und Ausschnitt bewegen

### Aufnehmen
Die App nimmt selbst nichts auf. Aufgenommen wird mit der Bildschirmaufnahme des iPhones
(Kontrollzentrum); das Video landet in der Fotos-App.

### Tipp fürs iPhone
In Safari: Teilen → „Zum Home-Bildschirm“. Dann startet die App ohne Safari-Leisten
und nutzt im Querformat den ganzen Bildschirm.

## Technik
Reines HTML/CSS/JavaScript ohne Build-Schritt. Gehostet über GitHub Pages.
Dateien: `index.html`, `style.css`, `app.js`, `sw.js` (Offline), `manifest.webmanifest`.
