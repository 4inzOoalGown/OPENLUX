# OPENLUX Lichtplaner

Eigenständige Windows-App für Lichtberechnungen in Innenräumen: Grundriss als DWG oder DXF laden, Räume darauf aufbauen, Leuchten mit echten Herstellerdaten (LDT/IES) setzen und genau rechnen.

## Starten

- **Installieren**: `Lichtplaner-Setup-<Version>.exe` ausführen. Installiert für den angemeldeten Benutzer (ohne Administratorrechte), legt Startmenü- und Desktop-Verknüpfung an und lässt sich unter Windows-Einstellungen > Apps deinstallieren.
- Die App läuft vollständig offline. Projekte werden als `.lpj` gespeichert (Strg+S) und öffnen sich per Doppelklick im Lichtplaner.
- Windows zeigt beim ersten Start des Setups eventuell „Der Computer wurde durch Windows geschützt“, weil das Setup nicht mit einem gekauften Zertifikat signiert ist. „Weitere Informationen“ > „Trotzdem ausführen“.

## Ablauf

1. **Plan importieren**: DWG oder DXF wählen, Einheit prüfen (mm, cm, m), Layer wie Bemassung und Text ausblenden, Geschoss wählen.
2. **Massstab** (falls nötig): zwei Punkte einer bekannten Strecke anklicken und die echte Länge eingeben. Nötig bei Plänen, die aus PDF erzeugt wurden.
3. **Räume**: mit „Raum zeichnen“ Ecken anklicken (rastet an Endpunkten der Planlinien ein, Shift = rechtwinklig) oder mit „Rechteck“ aufziehen. Beliebige Raumformen, auch L- und U-Formen, sind möglich. Eckpunkte eines gewählten Raums lassen sich ziehen.
4. **Raumdaten**: Raumhöhe, Nutzebene, Randzone, Reflexionsgrade, Wartungsfaktor, Anforderung Ēm und U0.
5. **Möblierung**: Vorlage links unter „Möbel“ wählen (Schreibtisch, Besprechungstisch, Werkbank, Schrank, Sideboard, Regal, Stellwand, Stuhl, Quader) und in den Plan klicken. Ziehen verschiebt, R dreht, Masse, Höhen und Reflexionsgrad rechts. Tischplatten werden als Arbeitsflächen bewertet.
6. **Leuchten**: „LDT/IES laden“ (mehrere Dateien möglich) oder „Eingeben …“ (Lichtstrom, Leistung, Masse und Lichtverteilung als Typ oder als Tabelle in cd/klm aus dem Datenblatt). Im Raum „Anzahl vorschlagen“ und „Anordnen“, oder einzeln mit „Leuchte setzen“. Leuchten ziehen, R dreht um 90°, Pfeiltasten schieben, Entf löscht.
7. **Berechnen**: rechnet alle Räume des Geschosses parallel.
8. **UGR-Blendung**: Grenzwert UGR_L pro Raum (Büro 19). Ohne eigene Beobachter rechnet die App an jeder Wandmitte (0.6 m im Raum, Augenhöhe 1.2 m, Blick in den Raum). Eigene Standorte setzt das Werkzeug „UGR-Beobachter“, Augenhöhe und Blickrichtung lassen sich beim Raum ändern.
9. **Ergebnisse**: Falschfarben und Rasterwerte im Plan, Kennwerte und Flächentabelle rechts, 3D-Ansicht (mit Falschfarben oder als Leuchtdichte-Bild), **Bericht (PDF)** und **CSV**.

## Rechenverfahren

- **Direktlicht**: Punkt für Punkt aus der Lichtstärkeverteilung I(C, γ) mit dem photometrischen Entfernungsgesetz E = I · cos ε / r². Grosse Leuchten werden in Teilquellen zerlegt. Symmetrien der LDT/IES-Dateien werden ausgewertet.
- **Indirektlicht**: Radiosity über Decke, Wände und Boden (ideal diffus). Formfaktoren numerisch integriert, im Nahbereich feiner unterteilt, Abschattung in nicht konvexen Räumen (z. B. L-Form).
- **Möbel**: Quader (Tischplatten als dünne Platte auf Tischhöhe). Sie werfen Schatten im Direktlicht, sind Teil der Radiosity mit eigenem Reflexionsgrad und verdecken die Sicht zwischen allen Flächen. Arbeitsflächen auf Tischen erhalten ein eigenes Raster nach EN 12464-1.
- **UGR**: nach CIE 117, UGR = 8 · lg(0.25 / Lb · Σ L² · ω / p²), mit Neuwerten. Leuchtdichte L aus der Lichtstärke Richtung Auge und der projizierten Leuchtfläche, Hintergrundleuchtdichte Lb aus dem Indirektlicht am Auge (Radiosity), Positionsindex p nach Guth (Näherungsformel). Gezählt werden Leuchten vor dem Beobachter und über der Augenhöhe.
- **Raster**: nach EN 12464-1, p = 0.2 · 5^log10(d), ohne Randzone. Ēm, Emin, U0 und Emin/Emax enthalten den Wartungsfaktor.

Geprüft mit `npm test`:

| Prüfung | Ergebnis |
|---|---|
| Direktlicht gegen Handrechnung (Punktquelle) | Abweichung 0.01 % |
| Energieerhaltung Rechteckraum, ρ = 0.5 | 99.87 % |
| Energieerhaltung L-Raum, ρ = 0.5 | 99.74 % |
| Abschattung hinter der Innenecke eines L-Raums | 0 lx Direktlicht |
| LDT einlesen, Lichtstrom integriert | Abweichung 0.06 % |
| Guth-Positionsindex gegen CIE-117-Tabelle (H/R 0.5) | 2.860 (Tabelle 2.86) |
| UGR einer Leuchte gegen Handrechnung | Abweichung 0.00 % |
| UGR Büro mit Opal-Panels (ca. 3200 cd/m²) | 20.0 bis 20.5 |
| Schatten unter einem Tisch (ohne Reflexion) | 0 lx |
| Arbeitsfläche Tischplatte gegen Handrechnung | Abweichung 0.012 % |
| Energieerhaltung mit Tisch, Schrank und Stellwand | 99.6 % |

## Grenzen

Räume mit senkrechten Wänden und ebener Decke, Möbel als Quader (keine Tischbeine, keine Rundformen). Noch nicht enthalten: Fenster und Tageslicht, schräge Decken, Notbeleuchtung, UGR-Tabellen nach CIE 117 (Tabellenverfahren). Kleine Leuchten unter 0.005 m² werden ohne die Korrektur nach CIE 232 gerechnet. Die drei generischen Leuchten sind Beispiele, keine echten Produkte.

## Entwicklung

```
npm install
npm run app      # bauen und mit Electron starten
npm test         # Rechenkern prüfen
npm run dist     # Setup.exe nach %LOCALAPPDATA%\Lichtplaner-build bauen
npm run icon     # Programmsymbol neu zeichnen
```

Bibliotheken: Electron, React, three.js, dxf-parser, LibreDWG (WebAssembly, GPL).

## Lizenz

GPL-3.0-or-later, siehe [LICENSE](LICENSE). Der mitgelieferte DWG-Leser LibreDWG (über `@mlightcad/libredwg-web`) steht unter GPL-3.0.
