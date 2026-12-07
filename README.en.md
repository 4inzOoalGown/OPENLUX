<div align="center">

<sub>**English** · [Deutsch](README.md) · [Español](README.es.md) · [Français](README.fr.md)</sub>

<img src="build/icon.png" alt="" width="96">

# OPENLUX Lichtplaner

**Indoor lighting calculation: load a floor plan, trace the walls, place luminaires, get exact results. Offline, on Windows.**

[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?style=flat-square)](#getting-started)
[![Offline](https://img.shields.io/badge/runs-offline-2ea44f?style=flat-square)](#getting-started)
[![Tests](https://img.shields.io/badge/calculation%20core-tested-2ea44f?style=flat-square)](#tested)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-lightgrey?style=flat-square)](LICENSE)

<img src="docs/1-grundriss-2d.png" alt="Floor plan with walls, furniture, false colours and UGR" width="860">

</div>

A DWG or DXF floor plan becomes a lighting project in a few clicks: take the walls from the plan, form rooms, add furniture, place luminaires with real manufacturer data (LDT, IES, GLDF) and let it calculate. You get false-colour plots, key values according to EN 12464-1, UGR according to CIE 117, a 3D view and a PDF report.

> The app itself is in German.

<table>
<tr>
<td width="50%"><img src="docs/2-3d-falschfarben.png" alt="3D view in false colours"></td>
<td width="50%"><img src="docs/3-3d-leuchtdichte.png" alt="Luminance from the radiosity"></td>
</tr>
<tr>
<td align="center"><sub>3D in false colours</sub></td>
<td align="center"><sub>Luminance from the radiosity</sub></td>
</tr>
</table>

## Highlights

- **Plan in, walls out:** click between the two lines of a wall in a DWG; thickness and course are recognised and corners joined.
- **Real luminaire data:** LDT, IES, GLDF and Zumtobel ZPF, your own luminaire library, 20 generic luminaire types and links to 27 manufacturers.
- **Downloads go straight into the library:** download the photometric data and you're done.
- **Calculated properly:** direct light point by point, indirect light by radiosity, furniture casts shadows, UGR glare per room.
- **Report as PDF and CSV**, projects saved as `.lpj` and opened with a double-click.
- **No internet, no administrator rights.**

## Getting started

1. Run `Lichtplaner-Setup-<version>.exe`. It installs for the signed-in user, without administrator rights, with shortcuts in the Start menu and on the desktop. Uninstall it under Windows Settings › Apps.
2. Save projects with Ctrl+S as `.lpj`; a double-click opens them again in the Lichtplaner.

> The setup isn't signed with a purchased certificate, so the first time Windows may say "Windows protected your PC". Click **More info › Run anyway**.

The Lichtplaner is also part of [OpenSuite](https://github.com/4inzOoalGown/OpenSuite).

## How a project goes

1. **Import the plan:** pick a DWG or DXF, check the unit (mm, cm, m), hide layers such as dimensions and text, choose the storey.
2. **Scale and origin:** for plans that were made from a PDF, click two points of a known distance and enter its real length. For the origin, click a point (a building corner, for example); it becomes 0 / 0.
3. **Walls:**
   - **Take wall** (key Q): click between the two lines of a wall in the DWG. Thickness and course are recognised, corners are joined to the neighbouring walls, duplicate walls are prevented.
   - **By hand:** set thickness, height and axis (centre, left, right) under "Wände" on the left, then trace the walls on the plan with "Wand" (key W). Shift draws at right angles, double-click or Enter finishes.
   - **Snapping** to endpoint, midpoint, intersection, line, perpendicular and both faces of a wall, otherwise in 15° steps.
   - **Typing dimensions:** `4.5` and Enter (length in the mouse direction), `4.5<90` (length and angle, Tab switches to the angle), `6x4` for a rectangle, `2;3` for coordinates.
   - **Fill room** (key F): click inside an area enclosed by walls. The room is created exactly along the inner faces of the walls, with the wall height as room height. Free-standing walls inside a room cast shadows.
4. **Rooms without walls:** click the corners with "Raum zeichnen" (snaps to plan lines, Shift = right angles) or drag one out with "Rechteck". L and U shapes work too, and the corners can be dragged afterwards.
5. **Room data:** room height, working plane, border zone, reflectances, maintenance factor, required Ēm and U0.
6. **Furniture:** the furniture catalogue offers 30 templates with standard dimensions (office, school, kitchen and break room, workshop and lab, reception and retail). Adjust the dimensions before placing, then click into the plan. Drag to move, R rotates. Table tops are evaluated as task areas.
7. **Luminaires:**
   - **Luminaire library:** keeps manufacturer data on this PC for all projects. Add LDT, IES, GLDF (the new standard of DIALux and Relux), Zumtobel product files (`.zpf`: the "Z→" icon in the article list on zumtobel.com), ZIP packages or whole folders, or drag them into the window. With search, manufacturer filter and light distribution curve.
   - **Take downloads automatically** (on by default): the Lichtplaner watches the Downloads folder. Every new LDT, IES, GLDF, ZPF or ZIP file with photometric data goes straight into the library.
   - **20 generic luminaire types** with typical datasheet values: panels, linear, direct/indirect pendants, downlights from 15° to 100°, spotlights, damp-proof, high-bay up to 30,000 lm.
   - **Links to 27 manufacturers and collections**, among them Zumtobel, Regiolux, the Relux luminaire search, Regent, Ribag, Belux, Trilux, Siteco, RZB, LTS, ERCO and Prolicht.
   - **Your own data:** "LDT/IES laden" (several files at once) or "Eingeben …": luminous flux, power, dimensions and light distribution as a type or as a table in cd/klm from the datasheet.
   - **Placing:** in a room, "Anzahl vorschlagen" (suggest a number) and "Anordnen" (arrange), or one by one with "Leuchte setzen". Drag to move, R rotates by 90°, arrow keys nudge, Delete removes.
8. **Calculate:** calculates every room of the storey in parallel.
9. **UGR glare:** a UGR_L limit per room (office 19). Without your own observers the app calculates at the middle of every wall (0.6 m into the room, eye height 1.2 m, looking into the room). The "UGR-Beobachter" tool places your own positions.
10. **Results:** false colours and grid values in the plan, key values and an area table, 3D view (false colours or luminance), **PDF report** and **CSV**.

## Calculation methods

| | |
|---|---|
| **Direct light** | Point by point from the luminous intensity distribution I(C, γ) using the photometric inverse-square law E = I · cos ε / r². Large luminaires are split into partial sources; the symmetries of the LDT/IES files are used. |
| **Indirect light** | Radiosity over ceiling, walls and floor (ideally diffuse). Form factors integrated numerically, subdivided more finely at close range, with occlusion in non-convex rooms (an L shape, for example). |
| **Furniture** | Boxes, table tops as a thin slab at table height. They cast shadows in the direct light, take part in the radiosity with their own reflectance and block the view between all surfaces. Task areas on tables get their own grid according to EN 12464-1. |
| **UGR** | According to CIE 117: UGR = 8 · lg(0.25 / Lb · Σ L² · ω / p²), with initial values. Luminance L from the luminous intensity towards the eye and the projected luminous area, background luminance Lb from the indirect light at the eye, position index p after Guth (approximation). Luminaires in front of the observer and above eye height are counted. |
| **Grid** | According to EN 12464-1: p = 0.2 · 5^log10(d), excluding the border zone. Ēm, Emin, U0 and Emin/Emax include the maintenance factor. |

## Tested

Every change to the calculation core goes through `npm test`.

<details>
<summary><b>All checks and results</b></summary>

| Check | Result |
|---|---|
| Direct light against a hand calculation (point source) | 0.01 % deviation |
| Energy conservation, rectangular room, ρ = 0.5 | 99.87 % |
| Energy conservation, L-shaped room, ρ = 0.5 | 99.74 % |
| Shadow behind the inner corner of an L-shaped room | 0 lx direct light |
| Reading an LDT, integrated luminous flux | 0.06 % deviation |
| Guth position index against the CIE 117 table (H/R 0.5) | 2.860 (table 2.86) |
| UGR of one luminaire against a hand calculation | 0.00 % deviation |
| UGR office with opal panels (about 3200 cd/m²) | 20.0 to 20.5 |
| Shadow under a table (no reflection) | 0 lx |
| Task area on a table top against a hand calculation | 0.012 % deviation |
| Energy conservation with table, cabinet and partition | 99.6 % |
| Room from walls, rectangle 6 × 4 m, 20 cm wall | 22.040 m² (exact) |
| Room from walls, L shape | 47.040 m², 6 corners (exact) |
| Open wall with a gap | no room (correctly detected) |
| Taking walls from double lines (30 cm and 12 cm) | rooms 36.480 m² and 22.912 m² (exact) |
| Generic luminaires: luminous flux, half-value angle | exactly as specified |
| Zumtobel ZPF (EULUMDAT inside XML) | name, order number, power and luminous flux correct |
| GLDF package with LDT in the ldc folder | light distribution read correctly |
| Downloads watcher | LDT and ZPF taken, PDF and unfinished downloads ignored |

</details>

## Limitations

- Rooms with vertical walls and a flat ceiling, furniture as boxes (no table legs, no round shapes).
- Not included yet: windows and daylight, sloped ceilings, emergency lighting, UGR tables according to CIE 117 (tabular method).
- Small luminaires under 0.005 m² are calculated without the CIE 232 correction.
- The three generic luminaires are examples, not real products.

## Pictures

<table>
<tr>
<td width="50%"><img src="docs/5-wand-uebernommen.png" alt="Taking a wall from the plan"></td>
<td width="50%"><img src="docs/7-moebel-katalog.png" alt="Furniture catalogue"></td>
</tr>
<tr>
<td align="center"><sub>Taking a wall from the plan</sub></td>
<td align="center"><sub>Furniture catalogue</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/8-bibliothek-generisch.png" alt="Luminaire library with generic luminaires"></td>
<td width="50%"><img src="docs/6-masseingabe.png" alt="Typing dimensions directly"></td>
</tr>
<tr>
<td align="center"><sub>Luminaire library</sub></td>
<td align="center"><sub>Typing dimensions</sub></td>
</tr>
</table>

## Development

```
npm install
npm run app      # build and start with Electron
npm test         # check the calculation core
node tests/app-check.mjs <exe>   # check the app in its invisible test mode (--lp-test)
npm run dist     # build Setup.exe into %LOCALAPPDATA%\Lichtplaner-build
npm run icon     # redraw the program icon
```

Built with Electron, React, three.js, dxf-parser and LibreDWG (WebAssembly).

## License

GPL-3.0-or-later, see [LICENSE](LICENSE). The bundled DWG reader LibreDWG (via `@mlightcad/libredwg-web`) is licensed under the GPL-3.0.
