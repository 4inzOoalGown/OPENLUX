# OPENLUX Lichtplaner

Eigenständige Windows-App für Lichtberechnungen in Innenräumen: Grundriss als DWG oder DXF laden, Wände nachziehen, Räume daraus bilden, möblieren, Leuchten mit echten Herstellerdaten (LDT/IES) setzen und genau rechnen. Läuft offline.

![Grundriss mit Wänden, Möbeln, Falschfarben und UGR](docs/1-grundriss-2d.png)

![3D-Ansicht in Falschfarben](docs/2-3d-falschfarben.png)

## Starten

- **Installieren**: `Lichtplaner-Setup-<Version>.exe` ausführen. Installiert für den angemeldeten Benutzer (ohne Administratorrechte), legt Startmenü- und Desktop-Verknüpfung an und lässt sich unter Windows-Einstellungen > Apps deinstallieren.
- Die App läuft vollständig offline. Projekte werden als `.lpj` gespeichert (Strg+S) und öffnen sich per Doppelklick im Lichtplaner.
- Windows zeigt beim ersten Start des Setups eventuell „Der Computer wurde durch Windows geschützt“, weil das Setup nicht mit einem gekauften Zertifikat signiert ist. „Weitere Informationen“ > „Trotzdem ausführen“.

## Ablauf

1. **Plan importieren**: DWG oder DXF wählen, Einheit prüfen (mm, cm, m), Layer wie Bemassung und Text ausblenden, Geschoss wählen.
2. **Massstab** (falls nötig): zwei Punkte einer bekannten Strecke anklicken und die echte Länge eingeben. Nötig bei Plänen, die aus PDF erzeugt wurden. **Nullpunkt**: einen Punkt anklicken (z. B. Gebäudeecke), er wird 0 / 0.
3. **Wand übernehmen** (Taste Q): im DWG zwischen die zwei Linien einer Wand klicken. Dicke und Verlauf werden erkannt, Ecken mit den Nachbarwänden verbunden, doppelte Wände verhindert. **Wände** von Hand: Dicke, Höhe und Achse (Mitte, links, rechts) links unter „Wände“ einstellen, mit „Wand“ (Taste W) die Wände auf dem Plan nachziehen. Der Cursor rastet an Planlinien und Wandecken ein, Shift zeichnet rechtwinklig, Doppelklick oder Enter beendet. **Einrasten** auf Endpunkt, Mitte, Schnittpunkt, Linie, Lot und beide Wandseiten, sonst in 15°-Schritten. **Masse tippen**: `4.5` und Enter (Länge in Mausrichtung), `4.5<90` (Länge und Winkel, Tab wechselt zum Winkel), `6x4` beim Rechteck, `2;3` für Koordinaten. **Raum füllen** (Taste F): in einen von Wänden umschlossenen Bereich klicken, der Raum entsteht exakt an den Wandinnenseiten mit der Wandhöhe als Raumhöhe. Freistehende Wände in einem Raum werfen Schatten.
4. **Räume** ohne Wände: mit „Raum zeichnen“ Ecken anklicken (rastet an Endpunkten der Planlinien ein, Shift = rechtwinklig) oder mit „Rechteck“ aufziehen. Beliebige Raumformen, auch L- und U-Formen, sind möglich. Eckpunkte eines gewählten Raums lassen sich ziehen.
5. **Raumdaten**: Raumhöhe, Nutzebene, Randzone, Reflexionsgrade, Wartungsfaktor, Anforderung Ēm und U0.
6. **Möblierung**: „Möbel-Katalog“ öffnet rechts 30 Vorlagen mit Standardmassen in den Gruppen Büro, Schule, Küche und Aufenthalt, Werkstatt und Labor, Empfang und Verkauf. Breite, Tiefe, Höhe vor dem Setzen anpassen, dann in den Plan klicken. Ziehen verschiebt, R dreht, Masse, Höhen und Reflexionsgrad rechts. Tischplatten werden als Arbeitsflächen bewertet.
7. **Leuchten**: **Downloads automatisch übernehmen** (in der Bibliothek, standardmässig an): Der Lichtplaner überwacht den Downloads-Ordner, jede neu heruntergeladene LDT-, IES-, GLDF-, ZPF- oder ZIP-Datei mit Lichtdaten kommt sofort in die Bibliothek. Die **Leuchtenbibliothek** sammelt Herstellerdaten dauerhaft auf diesem PC für alle Projekte. LDT, IES, GLDF (neuer Standard von DIALux und Relux), Zumtobel-Produktdateien (.zpf, auf zumtobel.com in der Artikelliste das Symbol „Z→“), ZIP-Pakete oder ganze Ordner hinzufügen oder ins Fenster ziehen, dazu 20 generische Leuchtenarten mit typischen Datenblattwerten (Panels, Langfeld, Pendel direkt/indirekt, Downlights 15° bis 100°, Strahler, Feuchtraum, Hallenstrahler bis 30 000 lm), mit Suche, Herstellerfilter, Lichtverteilungskurve und Links zu den Download-Seiten von 27 Herstellern und Sammlungen (Zumtobel, Regiolux, Relux-Leuchtensuche, Regent, Ribag, Belux, Trilux, Siteco, RZB, LTS, ERCO, Prolicht und weiteren). „LDT/IES laden“ (mehrere Dateien möglich) oder „Eingeben …“ (Lichtstrom, Leistung, Masse und Lichtverteilung als Typ oder als Tabelle in cd/klm aus dem Datenblatt). Im Raum „Anzahl vorschlagen“ und „Anordnen“, oder einzeln mit „Leuchte setzen“. Leuchten ziehen, R dreht um 90°, Pfeiltasten schieben, Entf löscht.
8. **Berechnen**: rechnet alle Räume des Geschosses parallel.
9. **UGR-Blendung**: Grenzwert UGR_L pro Raum (Büro 19). Ohne eigene Beobachter rechnet die App an jeder Wandmitte (0.6 m im Raum, Augenhöhe 1.2 m, Blick in den Raum). Eigene Standorte setzt das Werkzeug „UGR-Beobachter“, Augenhöhe und Blickrichtung lassen sich beim Raum ändern.
10. **Ergebnisse**: Falschfarben und Rasterwerte im Plan, Kennwerte und Flächentabelle rechts, 3D-Ansicht (mit Falschfarben oder als Leuchtdichte-Bild), **Bericht (PDF)** und **CSV**.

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
| Raum aus Wänden, Rechteck 6 × 4 m, Wand 20 cm | 22.040 m² (exakt) |
| Raum aus Wänden, L-Form | 47.040 m², 6 Ecken (exakt) |
| Offene Wand mit Lücke | kein Raum (richtig erkannt) |
| Wand übernehmen aus Doppellinien (30 cm und 12 cm) | Räume 36.480 m² und 22.912 m² (exakt) |
| Generische Leuchten: Lichtstrom, Halbwertswinkel | exakt wie angegeben |
| Zumtobel-ZPF (EULUMDAT im XML) | Name, Bestellnummer, Leistung und Lichtstrom richtig |
| GLDF-Paket mit LDT im Ordner ldc | Lichtverteilung richtig gelesen |
| Downloads-Überwachung | LDT und ZPF übernommen, PDF und unfertige Downloads ignoriert |

## Grenzen

Räume mit senkrechten Wänden und ebener Decke, Möbel als Quader (keine Tischbeine, keine Rundformen). Noch nicht enthalten: Fenster und Tageslicht, schräge Decken, Notbeleuchtung, UGR-Tabellen nach CIE 117 (Tabellenverfahren). Kleine Leuchten unter 0.005 m² werden ohne die Korrektur nach CIE 232 gerechnet. Die drei generischen Leuchten sind Beispiele, keine echten Produkte.

## Entwicklung

```
npm install
npm run app      # bauen und mit Electron starten
npm test         # Rechenkern prüfen
node tests/app-check.mjs <exe>   # Prüfung der App im unsichtbaren Testmodus (--lp-test)
npm run dist     # Setup.exe nach %LOCALAPPDATA%\Lichtplaner-build bauen
npm run icon     # Programmsymbol neu zeichnen
```

Bibliotheken: Electron, React, three.js, dxf-parser, LibreDWG (WebAssembly, GPL).

## Lizenz

GPL-3.0-or-later, siehe [LICENSE](LICENSE). Der mitgelieferte DWG-Leser LibreDWG (über `@mlightcad/libredwg-web`) steht unter GPL-3.0.

## Bilder

![Leuchtdichte aus der Radiosity](docs/3-3d-leuchtdichte.png)

![Wand übernehmen aus dem Plan](docs/5-wand-uebernommen.png)

![Möbel-Katalog](docs/7-moebel-katalog.png)

![Leuchtenbibliothek mit generischen Leuchten](docs/8-bibliothek-generisch.png)
