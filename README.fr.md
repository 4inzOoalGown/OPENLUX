<div align="center">

<sub>[English](README.en.md) · [Deutsch](README.md) · [Español](README.es.md) · **Français**</sub>

<img src="build/icon.png" alt="" width="96">

# OPENLUX Lichtplaner

**Calcul d'éclairage intérieur : charger le plan, reprendre les murs, placer les luminaires, calculer avec précision. Hors ligne, sous Windows.**

[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?style=flat-square)](#démarrer)
[![Hors ligne](https://img.shields.io/badge/fonctionne-hors%20ligne-2ea44f?style=flat-square)](#démarrer)
[![Tests](https://img.shields.io/badge/noyau%20de%20calcul-v%C3%A9rifi%C3%A9-2ea44f?style=flat-square)](#vérifié)
[![Licence : GPL-3.0](https://img.shields.io/badge/licence-GPL--3.0-lightgrey?style=flat-square)](LICENSE)

<img src="docs/1-grundriss-2d.png" alt="Plan avec murs, mobilier, fausses couleurs et UGR" width="860">

</div>

Un plan DWG ou DXF devient un projet d'éclairage en quelques clics : reprendre les murs du plan, former les locaux, les meubler, placer des luminaires avec de vraies données fabricant (LDT, IES, GLDF) et lancer le calcul. On obtient des fausses couleurs, les valeurs selon EN 12464-1, l'UGR selon CIE 117, une vue 3D et un rapport PDF.

> L'application elle-même est en allemand.

<table>
<tr>
<td width="50%"><img src="docs/2-3d-falschfarben.png" alt="Vue 3D en fausses couleurs"></td>
<td width="50%"><img src="docs/3-3d-leuchtdichte.png" alt="Luminance issue de la radiosité"></td>
</tr>
<tr>
<td align="center"><sub>3D en fausses couleurs</sub></td>
<td align="center"><sub>Luminance issue de la radiosité</sub></td>
</tr>
</table>

## L'essentiel

- **Le plan entre, les murs sortent :** un clic entre les deux traits d'un mur dans un DWG suffit ; l'épaisseur et le tracé sont reconnus, les angles raccordés.
- **De vraies données de luminaires :** LDT, IES, GLDF et ZPF de Zumtobel, une bibliothèque de luminaires à soi, 20 types génériques et des liens vers 27 fabricants.
- **Les téléchargements arrivent seuls dans la bibliothèque :** on télécharge les données photométriques, c'est tout.
- **Un calcul sérieux :** lumière directe point par point, lumière indirecte par radiosité, ombres portées du mobilier, éblouissement UGR par local.
- **Rapport en PDF et CSV**, projets enregistrés en `.lpj` qui s'ouvrent d'un double-clic.
- **Sans internet, sans droits d'administrateur.**

## Démarrer

1. Lancer `Lichtplaner-Setup-<version>.exe`. L'installation se fait pour l'utilisateur connecté, sans droits d'administrateur, avec des raccourcis dans le menu Démarrer et sur le bureau. Désinstallation sous Paramètres Windows › Applications.
2. Les projets s'enregistrent avec Ctrl+S au format `.lpj` ; un double-clic les rouvre dans le Lichtplaner.

> Le programme d'installation n'est pas signé avec un certificat payant. Au premier lancement, Windows peut donc afficher « Windows a protégé votre ordinateur ». Cliquer alors sur **Informations complémentaires › Exécuter quand même**.

Le Lichtplaner fait aussi partie d'[OpenSuite](https://github.com/4inzOoalGown/OpenSuite).

## Déroulement d'un projet

1. **Importer le plan :** choisir un DWG ou un DXF, vérifier l'unité (mm, cm, m), masquer les calques comme les cotes et les textes, choisir l'étage.
2. **Échelle et origine :** pour les plans issus d'un PDF, cliquer deux points d'une distance connue et saisir sa longueur réelle. Pour l'origine, cliquer un point (un angle du bâtiment, par exemple) ; il devient 0 / 0.
3. **Murs :**
   - **Reprendre un mur** (touche Q) : cliquer entre les deux traits d'un mur dans le DWG. L'épaisseur et le tracé sont reconnus, les angles raccordés aux murs voisins, les doublons évités.
   - **À la main :** régler l'épaisseur, la hauteur et l'axe (milieu, gauche, droite) à gauche sous « Wände », puis tracer les murs sur le plan avec « Wand » (touche W). Maj dessine à angle droit, double-clic ou Entrée termine.
   - **Accrochage** aux extrémités, milieux, intersections, lignes, perpendiculaires et aux deux faces du mur, sinon par pas de 15°.
   - **Saisir les cotes :** `4.5` puis Entrée (longueur dans la direction de la souris), `4.5<90` (longueur et angle, Tab passe à l'angle), `6x4` pour un rectangle, `2;3` pour des coordonnées.
   - **Remplir le local** (touche F) : cliquer dans une zone fermée par des murs. Le local est créé exactement sur les faces intérieures des murs, avec la hauteur des murs comme hauteur sous plafond. Les murs isolés dans un local projettent des ombres.
4. **Locaux sans murs :** cliquer les angles avec « Raum zeichnen » (accroche les traits du plan, Maj = angle droit) ou tirer un « Rechteck ». Les formes en L et en U fonctionnent aussi, et les sommets se déplacent après coup.
5. **Données du local :** hauteur, plan utile, zone périphérique, facteurs de réflexion, facteur de maintenance, Ēm et U0 exigés.
6. **Mobilier :** le catalogue propose 30 modèles aux dimensions standard (bureau, école, cuisine et salle de pause, atelier et laboratoire, accueil et vente). Ajuster les dimensions avant de placer, puis cliquer dans le plan. Glisser déplace, R fait pivoter. Les plateaux de table sont évalués comme zones de travail.
7. **Luminaires :**
   - **Bibliothèque de luminaires :** conserve les données des fabricants sur ce PC, pour tous les projets. Ajouter des LDT, IES, GLDF (le nouveau standard de DIALux et Relux), des fichiers produit Zumtobel (`.zpf` : l'icône « Z→ » dans la liste d'articles sur zumtobel.com), des paquets ZIP ou des dossiers entiers, ou les glisser dans la fenêtre. Avec recherche, filtre par fabricant et courbe photométrique.
   - **Reprendre automatiquement les téléchargements** (activé par défaut) : le Lichtplaner surveille le dossier Téléchargements. Chaque nouveau fichier LDT, IES, GLDF, ZPF ou ZIP contenant des données photométriques entre aussitôt dans la bibliothèque.
   - **20 types génériques de luminaires** avec des valeurs typiques de fiche technique : panneaux, réglettes, suspensions directes/indirectes, downlights de 15° à 100°, projecteurs, étanches, cloches industrielles jusqu'à 30 000 lm.
   - **Liens vers 27 fabricants et collections**, dont Zumtobel, Regiolux, la recherche de luminaires Relux, Regent, Ribag, Belux, Trilux, Siteco, RZB, LTS, ERCO et Prolicht.
   - **Données personnelles :** « LDT/IES laden » (plusieurs fichiers à la fois) ou « Eingeben … » : flux lumineux, puissance, dimensions et répartition lumineuse sous forme de type ou de tableau en cd/klm tiré de la fiche technique.
   - **Placer :** dans le local, « Anzahl vorschlagen » (proposer un nombre) et « Anordnen » (disposer), ou un par un avec « Leuchte setzen ». Glisser déplace, R pivote de 90°, les flèches décalent, Suppr efface.
8. **Calculer :** calcule tous les locaux de l'étage en parallèle.
9. **Éblouissement UGR :** valeur limite UGR_L par local (bureau 19). Sans observateurs définis, l'application calcule au milieu de chaque mur (0,6 m dans le local, hauteur des yeux 1,2 m, regard vers le local). L'outil « UGR-Beobachter » place vos propres positions.
10. **Résultats :** fausses couleurs et valeurs de la grille dans le plan, valeurs caractéristiques et tableau des surfaces, vue 3D (fausses couleurs ou luminance), **rapport PDF** et **CSV**.

## Méthodes de calcul

| | |
|---|---|
| **Lumière directe** | Point par point à partir de la répartition des intensités I(C, γ) avec la loi photométrique en inverse du carré E = I · cos ε / r². Les grands luminaires sont découpés en sources partielles, les symétries des fichiers LDT/IES sont exploitées. |
| **Lumière indirecte** | Radiosité sur plafond, murs et sol (diffusion idéale). Facteurs de forme intégrés numériquement, subdivisés plus finement à courte distance, occultation dans les locaux non convexes (en L, par exemple). |
| **Mobilier** | Parallélépipèdes, plateaux de table sous forme de plaque mince à hauteur de table. Ils projettent des ombres en lumière directe, participent à la radiosité avec leur propre facteur de réflexion et masquent la vue entre toutes les surfaces. Les zones de travail sur les tables reçoivent leur propre grille selon EN 12464-1. |
| **UGR** | Selon CIE 117 : UGR = 8 · lg(0,25 / Lb · Σ L² · ω / p²), avec les valeurs initiales. Luminance L à partir de l'intensité en direction de l'œil et de la surface lumineuse projetée, luminance de fond Lb à partir de la lumière indirecte à l'œil, indice de position p selon Guth (formule approchée). Sont comptés les luminaires devant l'observateur et au-dessus de la hauteur des yeux. |
| **Grille** | Selon EN 12464-1 : p = 0,2 · 5^log10(d), sans zone périphérique. Ēm, Emin, U0 et Emin/Emax incluent le facteur de maintenance. |

## Vérifié

Chaque modification du noyau de calcul passe par `npm test`.

<details>
<summary><b>Toutes les vérifications et leurs résultats</b></summary>

| Vérification | Résultat |
|---|---|
| Lumière directe contre calcul manuel (source ponctuelle) | écart 0,01 % |
| Conservation de l'énergie, local rectangulaire, ρ = 0,5 | 99,87 % |
| Conservation de l'énergie, local en L, ρ = 0,5 | 99,74 % |
| Ombre derrière l'angle intérieur d'un local en L | 0 lx de lumière directe |
| Lecture d'un LDT, flux lumineux intégré | écart 0,06 % |
| Indice de position de Guth contre la table CIE 117 (H/R 0,5) | 2,860 (table 2,86) |
| UGR d'un luminaire contre calcul manuel | écart 0,00 % |
| UGR bureau avec panneaux opales (env. 3200 cd/m²) | 20,0 à 20,5 |
| Ombre sous une table (sans réflexion) | 0 lx |
| Zone de travail sur plateau contre calcul manuel | écart 0,012 % |
| Conservation de l'énergie avec table, armoire et cloison | 99,6 % |
| Local à partir de murs, rectangle 6 × 4 m, mur de 20 cm | 22,040 m² (exact) |
| Local à partir de murs, forme en L | 47,040 m², 6 angles (exact) |
| Mur ouvert avec une lacune | aucun local (correctement détecté) |
| Reprise de murs à partir de doubles traits (30 cm et 12 cm) | locaux de 36,480 m² et 22,912 m² (exact) |
| Luminaires génériques : flux lumineux, angle de demi-intensité | exactement comme indiqué |
| ZPF Zumtobel (EULUMDAT dans du XML) | nom, référence, puissance et flux lumineux corrects |
| Paquet GLDF avec LDT dans le dossier ldc | répartition lumineuse lue correctement |
| Surveillance des téléchargements | LDT et ZPF repris, PDF et téléchargements inachevés ignorés |

</details>

## Limites

- Locaux à murs verticaux et plafond plat, mobilier en parallélépipèdes (pas de pieds de table, pas de formes rondes).
- Pas encore inclus : fenêtres et lumière du jour, plafonds inclinés, éclairage de secours, tables UGR selon CIE 117 (méthode tabulaire).
- Les petits luminaires de moins de 0,005 m² sont calculés sans la correction selon CIE 232.
- Les trois luminaires génériques sont des exemples, pas de vrais produits.

## Images

<table>
<tr>
<td width="50%"><img src="docs/5-wand-uebernommen.png" alt="Reprendre un mur depuis le plan"></td>
<td width="50%"><img src="docs/7-moebel-katalog.png" alt="Catalogue de mobilier"></td>
</tr>
<tr>
<td align="center"><sub>Reprendre un mur depuis le plan</sub></td>
<td align="center"><sub>Catalogue de mobilier</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/8-bibliothek-generisch.png" alt="Bibliothèque de luminaires avec luminaires génériques"></td>
<td width="50%"><img src="docs/6-masseingabe.png" alt="Saisir les cotes directement"></td>
</tr>
<tr>
<td align="center"><sub>Bibliothèque de luminaires</sub></td>
<td align="center"><sub>Saisir les cotes</sub></td>
</tr>
</table>

## Développement

```
npm install
npm run app      # compiler et lancer avec Electron
npm test         # vérifier le noyau de calcul
node tests/app-check.mjs <exe>   # vérifier l'application dans son mode de test invisible (--lp-test)
npm run dist     # construire Setup.exe dans %LOCALAPPDATA%\Lichtplaner-build
npm run icon     # redessiner l'icône du programme
```

Construit avec Electron, React, three.js, dxf-parser et LibreDWG (WebAssembly).

## Licence

GPL-3.0-or-later, voir [LICENSE](LICENSE). Le lecteur DWG fourni, LibreDWG (via `@mlightcad/libredwg-web`), est sous licence GPL-3.0.
