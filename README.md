# OPENLUX Lichtplaner

Eigenständige Windows-App für Lichtberechnungen in Innenräumen: Grundriss als DWG oder DXF laden, Räume darauf aufbauen, Leuchten mit echten Herstellerdaten (LDT/IES) setzen und genau rechnen.

## Starten

- Fertige App: Verknüpfung **Lichtplaner** auf dem Desktop, bzw. `%LOCALAPPDATA%\Programs\Lichtplaner\win-unpacked\Lichtplaner.exe`.
- Projekte werden als `.lpj` gespeichert (Strg+S).

## Ablauf

1. **Plan importieren**: DWG oder DXF wählen, Einheit prüfen (mm, cm, m), Layer wie Bemassung und Text ausblenden, Geschoss wählen.
2. **Massstab** (falls nötig): zwei Punkte einer bekannten Strecke anklicken und die echte Länge eingeben. Nötig bei Plänen, die aus PDF erzeugt wurden.
3. **Räume**: mit „Raum zeichnen“ Ecken anklicken (rastet an Endpunkten der Planlinien ein, Shift = rechtwinklig) oder mit „Rechteck“ aufziehen. Beliebige Raumformen, auch L- und U-Formen, sind möglich. Eckpunkte eines gewählten Raums lassen sich ziehen.
4. **Raumdaten**: Raumhöhe, Nutzebene, Randzone, Reflexionsgrade, Wartungsfaktor, Anforderung Ēm und U0.
5. **Leuchten**: „LDT/IES laden“ (mehrere Dateien möglich) oder „Eingeben …“ (Lichtstrom, Leistung, Masse und Lichtverteilung als Typ oder als Tabelle in cd/klm aus dem Datenblatt). Im Raum „Anzahl vorschlagen“ und „Anordnen“, oder einzeln mit „Leuchte setzen“. Leuchten ziehen, R dreht um 90°, Pfeiltasten schieben, Entf löscht.
6. **Berechnen**: rechnet alle Räume des Geschosses parallel.
7. **Ergebnisse**: Falschfarben und Rasterwerte im Plan, Kennwerte und Flächentabelle rechts, 3D-Ansicht (mit Falschfarben oder als Leuchtdichte-Bild), **Bericht (PDF)** und **CSV**.

## Rechenverfahren

- **Direktlicht**: Punkt für Punkt aus der Lichtstärkeverteilung I(C, γ) mit dem photometrischen Entfernungsgesetz E = I · cos ε / r². Grosse Leuchten werden in Teilquellen zerlegt. Symmetrien der LDT/IES-Dateien werden ausgewertet.
- **Indirektlicht**: Radiosity über Decke, Wände und Boden (ideal diffus). Formfaktoren numerisch integriert, im Nahbereich feiner unterteilt, Abschattung in nicht konvexen Räumen (z. B. L-Form).
- **Raster**: nach EN 12464-1, p = 0.2 · 5^log10(d), ohne Randzone. Ēm, Emin, U0 und Emin/Emax enthalten den Wartungsfaktor.

Geprüft mit `npm test`:

| Prüfung | Ergebnis |
|---|---|
| Direktlicht gegen Handrechnung (Punktquelle) | Abweichung 0.01 % |
| Energieerhaltung Rechteckraum, ρ = 0.5 | 99.87 % |
| Energieerhaltung L-Raum, ρ = 0.5 | 99.74 % |
| Abschattung hinter der Innenecke eines L-Raums | 0 lx Direktlicht |
| LDT einlesen, Lichtstrom integriert | Abweichung 0.06 % |

## Grenzen

Leere Räume mit senkrechten Wänden und ebener Decke. Noch nicht enthalten: Möbel und Hindernisse, Fenster und Tageslicht, schräge Decken, UGR-Blendungsbewertung, Notbeleuchtung. Die drei generischen Leuchten sind Beispiele, keine echten Produkte.

## Entwicklung

```
npm install
npm run app      # bauen und mit Electron starten
npm test         # Rechenkern prüfen
npm run dist     # App nach %LOCALAPPDATA%\Programs\Lichtplaner verpacken
```

Bibliotheken: Electron, React, three.js, dxf-parser, LibreDWG (WebAssembly, GPL).

## Lizenz

GPL-3.0-or-later, siehe [LICENSE](LICENSE). Der mitgelieferte DWG-Leser LibreDWG (über `@mlightcad/libredwg-web`) steht unter GPL-3.0.
