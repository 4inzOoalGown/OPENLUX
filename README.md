<div align="center">

<sub>[English](README.en.md) · **Deutsch** · [Español](README.es.md) · [Français](README.fr.md)</sub>

<img src="build/icon.png" alt="" width="96">

# OPENLUX Lichtplaner

**Lichtberechnung für Innenräume: Plan laden, Wände nachziehen, Leuchten setzen, genau rechnen. Offline, auf Windows.**

[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?style=flat-square)](#starten)
[![Offline](https://img.shields.io/badge/l%C3%A4uft-offline-2ea44f?style=flat-square)](#starten)
[![Tests](https://img.shields.io/badge/Rechenkern-gepr%C3%BCft-2ea44f?style=flat-square)](#geprüft)
[![Lizenz: GPL-3.0](https://img.shields.io/badge/Lizenz-GPL--3.0-lightgrey?style=flat-square)](LICENSE)

<img src="docs/1-grundriss-2d.png" alt="Grundriss mit Wänden, Möbeln, Falschfarben und UGR" width="860">

</div>

Ein DWG- oder DXF-Grundriss wird in wenigen Klicks zum Lichtprojekt: Wände aus dem Plan übernehmen, Räume bilden, möblieren, Leuchten mit echten Herstellerdaten (LDT, IES, GLDF) setzen und rechnen lassen. Heraus kommen Falschfarben, Kennwerte nach EN 12464-1, UGR nach CIE 117, eine 3D-Ansicht und ein PDF-Bericht.

<table>
<tr>
<td width="50%"><img src="docs/2-3d-falschfarben.png" alt="3D-Ansicht in Falschfarben"></td>
<td width="50%"><img src="docs/3-3d-leuchtdichte.png" alt="Leuchtdichte aus der Radiosity"></td>
</tr>
<tr>
<td align="center"><sub>3D in Falschfarben</sub></td>
<td align="center"><sub>Leuchtdichte aus der Radiosity</sub></td>
</tr>
</table>

## Das Wichtigste

- **Plan rein, Wände raus:** In ein DWG zwischen die zwei Linien einer Wand klicken, Dicke und Verlauf werden erkannt, Ecken verbunden.
- **Echte Leuchtendaten:** LDT, IES, GLDF und Zumtobel-ZPF, eine eigene Leuchtenbibliothek, 20 generische Leuchtenarten und Links zu 27 Herstellern.
- **Downloads landen automatisch in der Bibliothek:** Lichtdaten herunterladen, fertig.
- **Genau gerechnet:** Direktlicht Punkt für Punkt, Indirektlicht per Radiosity, Möbel werfen Schatten, UGR-Blendung pro Raum.
- **Bericht als PDF und CSV**, Projekte als `.lpj` per Doppelklick öffnen.
- **Ohne Internet, ohne Administratorrechte.**

## Starten

1. `Lichtplaner-Setup-<Version>.exe` ausführen. Installiert wird für den angemeldeten Benutzer, ohne Administratorrechte, mit Verknüpfung im Startmenü und auf dem Desktop. Deinstallieren unter Windows-Einstellungen › Apps.
2. Projekte speichern mit Strg+S als `.lpj`, ein Doppelklick öffnet sie wieder im Lichtplaner.

> Das Setup ist nicht mit einem gekauften Zertifikat signiert. Windows zeigt deshalb beim ersten Start eventuell „Der Computer wurde durch Windows geschützt“. Dann **Weitere Informationen › Trotzdem ausführen**.

Der Lichtplaner ist auch in [OpenSuite](https://github.com/4inzOoalGown/OpenSuite) enthalten.

## So läuft ein Projekt

1. **Plan importieren:** DWG oder DXF wählen, Einheit prüfen (mm, cm, m), Layer wie Bemassung und Text ausblenden, Geschoss wählen.
2. **Massstab und Nullpunkt:** Bei Plänen, die aus PDF erzeugt wurden, zwei Punkte einer bekannten Strecke anklicken und die echte Länge eingeben. Für den Nullpunkt einen Punkt anklicken (z. B. eine Gebäudeecke), er wird 0 / 0.
3. **Wände:**
   - **Wand übernehmen** (Taste Q): im DWG zwischen die zwei Linien einer Wand klicken. Dicke und Verlauf werden erkannt, Ecken mit den Nachbarwänden verbunden, doppelte Wände verhindert.
   - **Von Hand:** Dicke, Höhe und Achse (Mitte, links, rechts) links unter „Wände“ einstellen, dann mit „Wand“ (Taste W) auf dem Plan nachziehen. Shift zeichnet rechtwinklig, Doppelklick oder Enter beendet.
   - **Einrasten** auf Endpunkt, Mitte, Schnittpunkt, Linie, Lot und beide Wandseiten, sonst in 15°-Schritten.
   - **Masse tippen:** `4.5` und Enter (Länge in Mausrichtung), `4.5<90` (Länge und Winkel, Tab wechselt zum Winkel), `6x4` beim Rechteck, `2;3` für Koordinaten.
   - **Raum füllen** (Taste F): in einen von Wänden umschlossenen Bereich klicken. Der Raum entsteht exakt an den Wandinnenseiten, mit der Wandhöhe als Raumhöhe. Freistehende Wände im Raum werfen Schatten.
4. **Räume ohne Wände:** mit „Raum zeichnen“ Ecken anklicken (rastet an Planlinien ein, Shift = rechtwinklig) oder mit „Rechteck“ aufziehen. Auch L- und U-Formen sind möglich, Eckpunkte lassen sich nachträglich ziehen.
5. **Raumdaten:** Raumhöhe, Nutzebene, Randzone, Reflexionsgrade, Wartungsfaktor, Anforderung Ēm und U0.
6. **Möblierung:** Der „Möbel-Katalog“ bietet 30 Vorlagen mit Standardmassen (Büro, Schule, Küche und Aufenthalt, Werkstatt und Labor, Empfang und Verkauf). Masse vor dem Setzen anpassen, dann in den Plan klicken. Ziehen verschiebt, R dreht. Tischplatten werden als Arbeitsflächen bewertet.
7. **Leuchten:**
   - **Leuchtenbibliothek:** sammelt Herstellerdaten dauerhaft auf diesem PC, für alle Projekte. LDT, IES, GLDF (der neue Standard von DIALux und Relux), Zumtobel-Produktdateien (`.zpf`, auf zumtobel.com in der Artikelliste das Symbol „Z→“), ZIP-Pakete oder ganze Ordner hinzufügen oder ins Fenster ziehen. Mit Suche, Herstellerfilter und Lichtverteilungskurve.
   - **Downloads automatisch übernehmen** (standardmässig an): Der Lichtplaner überwacht den Downloads-Ordner. Jede neue LDT-, IES-, GLDF-, ZPF- oder ZIP-Datei mit Lichtdaten kommt sofort in die Bibliothek.
   - **20 generische Leuchtenarten** mit typischen Datenblattwerten: Panels, Langfeld, Pendel direkt/indirekt, Downlights 15° bis 100°, Strahler, Feuchtraum, Hallenstrahler bis 30 000 lm.
   - **Links zu 27 Herstellern und Sammlungen**, darunter Zumtobel, Regiolux, die Relux-Leuchtensuche, Regent, Ribag, Belux, Trilux, Siteco, RZB, LTS, ERCO und Prolicht.
   - **Eigene Daten:** „LDT/IES laden“ (mehrere Dateien möglich) oder „Eingeben …“: Lichtstrom, Leistung, Masse und Lichtverteilung als Typ oder als Tabelle in cd/klm aus dem Datenblatt.
   - **Setzen:** im Raum „Anzahl vorschlagen“ und „Anordnen“, oder einzeln mit „Leuchte setzen“. Ziehen verschiebt, R dreht um 90°, Pfeiltasten schieben, Entf löscht.
8. **Berechnen:** rechnet alle Räume des Geschosses parallel.
9. **UGR-Blendung:** Grenzwert UGR_L pro Raum (Büro 19). Ohne eigene Beobachter rechnet die App an jeder Wandmitte (0.6 m im Raum, Augenhöhe 1.2 m, Blick in den Raum). Eigene Standorte setzt das Werkzeug „UGR-Beobachter“.
10. **Ergebnisse:** Falschfarben und Rasterwerte im Plan, Kennwerte und Flächentabelle, 3D-Ansicht (Falschfarben oder Leuchtdichte), **Bericht als PDF** und **CSV**.

## Rechenverfahren

| | |
|---|---|
| **Direktlicht** | Punkt für Punkt aus der Lichtstärkeverteilung I(C, γ) mit dem photometrischen Entfernungsgesetz E = I · cos ε / r². Grosse Leuchten werden in Teilquellen zerlegt, Symmetrien der LDT/IES-Dateien ausgewertet. |
| **Indirektlicht** | Radiosity über Decke, Wände und Boden (ideal diffus). Formfaktoren numerisch integriert, im Nahbereich feiner unterteilt, Abschattung in nicht konvexen Räumen (z. B. L-Form). |
| **Möbel** | Quader, Tischplatten als dünne Platte auf Tischhöhe. Sie werfen Schatten im Direktlicht, sind Teil der Radiosity mit eigenem Reflexionsgrad und verdecken die Sicht zwischen allen Flächen. Arbeitsflächen auf Tischen erhalten ein eigenes Raster nach EN 12464-1. |
| **UGR** | Nach CIE 117: UGR = 8 · lg(0.25 / Lb · Σ L² · ω / p²), mit Neuwerten. Leuchtdichte L aus der Lichtstärke Richtung Auge und der projizierten Leuchtfläche, Hintergrundleuchtdichte Lb aus dem Indirektlicht am Auge, Positionsindex p nach Guth (Näherungsformel). Gezählt werden Leuchten vor dem Beobachter und über der Augenhöhe. |
| **Raster** | Nach EN 12464-1: p = 0.2 · 5^log10(d), ohne Randzone. Ēm, Emin, U0 und Emin/Emax enthalten den Wartungsfaktor. |

## Geprüft

Jede Änderung am Rechenkern läuft durch `npm test`.

<details>
<summary><b>Alle Prüfungen und Ergebnisse</b></summary>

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

</details>

## Grenzen

- Räume mit senkrechten Wänden und ebener Decke, Möbel als Quader (keine Tischbeine, keine Rundformen).
- Noch nicht enthalten: Fenster und Tageslicht, schräge Decken, Notbeleuchtung, UGR-Tabellen nach CIE 117 (Tabellenverfahren).
- Kleine Leuchten unter 0.005 m² werden ohne die Korrektur nach CIE 232 gerechnet.
- Die drei generischen Leuchten sind Beispiele, keine echten Produkte.

## Bilder

<table>
<tr>
<td width="50%"><img src="docs/5-wand-uebernommen.png" alt="Wand übernehmen aus dem Plan"></td>
<td width="50%"><img src="docs/7-moebel-katalog.png" alt="Möbel-Katalog"></td>
</tr>
<tr>
<td align="center"><sub>Wand aus dem Plan übernehmen</sub></td>
<td align="center"><sub>Möbel-Katalog</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/8-bibliothek-generisch.png" alt="Leuchtenbibliothek mit generischen Leuchten"></td>
<td width="50%"><img src="docs/6-masseingabe.png" alt="Masse direkt eintippen"></td>
</tr>
<tr>
<td align="center"><sub>Leuchtenbibliothek</sub></td>
<td align="center"><sub>Masse eintippen</sub></td>
</tr>
</table>

## Entwicklung

```
npm install
npm run app      # bauen und mit Electron starten
npm test         # Rechenkern prüfen
node tests/app-check.mjs <exe>   # Prüfung der App im unsichtbaren Testmodus (--lp-test)
npm run dist     # Setup.exe nach %LOCALAPPDATA%\Lichtplaner-build bauen
npm run icon     # Programmsymbol neu zeichnen
```

Gebaut mit Electron, React, three.js, dxf-parser und LibreDWG (WebAssembly).

## Lizenz

GPL-3.0-or-later, siehe [LICENSE](LICENSE). Der mitgelieferte DWG-Leser LibreDWG (über `@mlightcad/libredwg-web`) steht unter der GPL-3.0.
