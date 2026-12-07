<div align="center">

<sub>[English](README.en.md) · [Deutsch](README.md) · **Español** · [Français](README.fr.md)</sub>

<img src="build/icon.png" alt="" width="96">

# OPENLUX Lichtplaner

**Cálculo de iluminación interior: cargar el plano, repasar las paredes, colocar luminarias y calcular con precisión. Sin conexión, en Windows.**

[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?style=flat-square)](#primeros-pasos)
[![Sin conexión](https://img.shields.io/badge/funciona-sin%20conexi%C3%B3n-2ea44f?style=flat-square)](#primeros-pasos)
[![Pruebas](https://img.shields.io/badge/n%C3%BAcleo%20de%20c%C3%A1lculo-probado-2ea44f?style=flat-square)](#comprobado)
[![Licencia: GPL-3.0](https://img.shields.io/badge/licencia-GPL--3.0-lightgrey?style=flat-square)](LICENSE)

<img src="docs/1-grundriss-2d.png" alt="Plano con paredes, muebles, falsos colores y UGR" width="860">

</div>

Un plano DWG o DXF se convierte en un proyecto de iluminación en pocos clics: tomar las paredes del plano, formar las salas, amueblarlas, colocar luminarias con datos reales del fabricante (LDT, IES, GLDF) y dejar que calcule. El resultado: falsos colores, valores característicos según EN 12464-1, UGR según CIE 117, una vista 3D y un informe en PDF.

> La aplicación está en alemán.

<table>
<tr>
<td width="50%"><img src="docs/2-3d-falschfarben.png" alt="Vista 3D en falsos colores"></td>
<td width="50%"><img src="docs/3-3d-leuchtdichte.png" alt="Luminancia a partir de la radiosidad"></td>
</tr>
<tr>
<td align="center"><sub>3D en falsos colores</sub></td>
<td align="center"><sub>Luminancia a partir de la radiosidad</sub></td>
</tr>
</table>

## Lo más importante

- **Entra el plano, salen las paredes:** basta un clic entre las dos líneas de una pared en un DWG; se reconocen el espesor y el trazado y se unen las esquinas.
- **Datos reales de luminarias:** LDT, IES, GLDF y ZPF de Zumtobel, una biblioteca de luminarias propia, 20 tipos genéricos y enlaces a 27 fabricantes.
- **Las descargas van solas a la biblioteca:** descargas los datos fotométricos y listo.
- **Cálculo riguroso:** luz directa punto por punto, luz indirecta por radiosidad, los muebles proyectan sombras, deslumbramiento UGR por sala.
- **Informe en PDF y CSV**, proyectos guardados como `.lpj` que se abren con doble clic.
- **Sin internet y sin derechos de administrador.**

## Primeros pasos

1. Ejecuta `Lichtplaner-Setup-<versión>.exe`. Se instala para el usuario que ha iniciado sesión, sin derechos de administrador, con accesos directos en el menú Inicio y en el escritorio. Se desinstala en Configuración de Windows › Aplicaciones.
2. Los proyectos se guardan con Ctrl+S como `.lpj`; un doble clic los vuelve a abrir en el Lichtplaner.

> El instalador no está firmado con un certificado de pago, así que la primera vez Windows puede mostrar «Windows protegió tu PC». Haz clic en **Más información › Ejecutar de todas formas**.

El Lichtplaner también forma parte de [OpenSuite](https://github.com/4inzOoalGown/OpenSuite).

## Cómo se hace un proyecto

1. **Importar el plano:** elige un DWG o DXF, comprueba la unidad (mm, cm, m), oculta capas como cotas y textos y elige la planta.
2. **Escala y origen:** en planos generados a partir de un PDF, haz clic en dos puntos de una distancia conocida e introduce su longitud real. Para el origen, haz clic en un punto (por ejemplo, una esquina del edificio); pasa a ser 0 / 0.
3. **Paredes:**
   - **Tomar pared** (tecla Q): haz clic entre las dos líneas de una pared en el DWG. Se reconocen el espesor y el trazado, las esquinas se unen con las paredes vecinas y se evitan paredes duplicadas.
   - **A mano:** ajusta espesor, altura y eje (centro, izquierda, derecha) a la izquierda en «Wände» y repasa las paredes en el plano con «Wand» (tecla W). Mayús dibuja en ángulo recto; doble clic o Intro termina.
   - **Ajuste** a punto final, punto medio, intersección, línea, perpendicular y ambas caras de la pared; si no, en pasos de 15°.
   - **Teclear medidas:** `4.5` e Intro (longitud en la dirección del ratón), `4.5<90` (longitud y ángulo, Tab pasa al ángulo), `6x4` para un rectángulo, `2;3` para coordenadas.
   - **Rellenar sala** (tecla F): haz clic dentro de una zona cerrada por paredes. La sala se crea exactamente en las caras interiores de las paredes, con la altura de la pared como altura de la sala. Las paredes exentas dentro de una sala proyectan sombra.
4. **Salas sin paredes:** marca las esquinas con «Raum zeichnen» (se ajusta a las líneas del plano, Mayús = ángulo recto) o arrastra un «Rechteck». También funcionan formas en L y en U, y las esquinas se pueden mover después.
5. **Datos de la sala:** altura, plano de trabajo, zona perimetral, reflectancias, factor de mantenimiento, Ēm y U0 exigidos.
6. **Mobiliario:** el catálogo ofrece 30 plantillas con medidas estándar (oficina, escuela, cocina y sala de descanso, taller y laboratorio, recepción y venta). Ajusta las medidas antes de colocarlas y haz clic en el plano. Arrastrar mueve, R gira. Los tableros de mesa se evalúan como áreas de tarea.
7. **Luminarias:**
   - **Biblioteca de luminarias:** guarda los datos de los fabricantes en este PC para todos los proyectos. Añade LDT, IES, GLDF (el nuevo estándar de DIALux y Relux), archivos de producto de Zumtobel (`.zpf`: el icono «Z→» en la lista de artículos de zumtobel.com), paquetes ZIP o carpetas enteras, o arrástralos a la ventana. Con búsqueda, filtro por fabricante y curva de distribución.
   - **Tomar las descargas automáticamente** (activado por defecto): el Lichtplaner vigila la carpeta Descargas. Cada archivo nuevo LDT, IES, GLDF, ZPF o ZIP con datos fotométricos entra al momento en la biblioteca.
   - **20 tipos genéricos de luminaria** con valores típicos de ficha técnica: paneles, lineales, suspendidas directas/indirectas, downlights de 15° a 100°, proyectores, estancas, campanas industriales de hasta 30 000 lm.
   - **Enlaces a 27 fabricantes y colecciones**, entre ellos Zumtobel, Regiolux, el buscador de luminarias de Relux, Regent, Ribag, Belux, Trilux, Siteco, RZB, LTS, ERCO y Prolicht.
   - **Datos propios:** «LDT/IES laden» (varios archivos a la vez) o «Eingeben …»: flujo luminoso, potencia, medidas y distribución como tipo o como tabla en cd/klm de la ficha técnica.
   - **Colocar:** en la sala, «Anzahl vorschlagen» (proponer cantidad) y «Anordnen» (distribuir), o una a una con «Leuchte setzen». Arrastrar mueve, R gira 90°, las flechas desplazan, Supr borra.
8. **Calcular:** calcula todas las salas de la planta en paralelo.
9. **Deslumbramiento UGR:** límite UGR_L por sala (oficina 19). Sin observadores propios, la aplicación calcula en el centro de cada pared (0,6 m dentro de la sala, altura de los ojos 1,2 m, mirando hacia la sala). La herramienta «UGR-Beobachter» coloca posiciones propias.
10. **Resultados:** falsos colores y valores de la retícula en el plano, valores característicos y tabla de superficies, vista 3D (falsos colores o luminancia), **informe en PDF** y **CSV**.

## Métodos de cálculo

| | |
|---|---|
| **Luz directa** | Punto por punto a partir de la distribución de intensidad luminosa I(C, γ) con la ley fotométrica de la inversa del cuadrado E = I · cos ε / r². Las luminarias grandes se dividen en fuentes parciales y se aprovechan las simetrías de los archivos LDT/IES. |
| **Luz indirecta** | Radiosidad sobre techo, paredes y suelo (difusión ideal). Factores de forma integrados numéricamente, subdivididos con más detalle a corta distancia, con ocultación en salas no convexas (por ejemplo, en L). |
| **Muebles** | Prismas, tableros de mesa como una placa fina a la altura de la mesa. Proyectan sombra en la luz directa, participan en la radiosidad con su propia reflectancia y bloquean la visión entre todas las superficies. Las áreas de tarea sobre mesas reciben su propia retícula según EN 12464-1. |
| **UGR** | Según CIE 117: UGR = 8 · lg(0,25 / Lb · Σ L² · ω / p²), con valores iniciales. Luminancia L a partir de la intensidad hacia el ojo y la superficie luminosa proyectada, luminancia de fondo Lb a partir de la luz indirecta en el ojo, índice de posición p según Guth (fórmula aproximada). Se cuentan las luminarias delante del observador y por encima de la altura de los ojos. |
| **Retícula** | Según EN 12464-1: p = 0,2 · 5^log10(d), sin zona perimetral. Ēm, Emin, U0 y Emin/Emax incluyen el factor de mantenimiento. |

## Comprobado

Cada cambio en el núcleo de cálculo pasa por `npm test`.

<details>
<summary><b>Todas las comprobaciones y resultados</b></summary>

| Comprobación | Resultado |
|---|---|
| Luz directa frente a cálculo a mano (fuente puntual) | desviación 0,01 % |
| Conservación de la energía, sala rectangular, ρ = 0,5 | 99,87 % |
| Conservación de la energía, sala en L, ρ = 0,5 | 99,74 % |
| Sombra detrás de la esquina interior de una sala en L | 0 lx de luz directa |
| Lectura de un LDT, flujo luminoso integrado | desviación 0,06 % |
| Índice de posición de Guth frente a la tabla CIE 117 (H/R 0,5) | 2,860 (tabla 2,86) |
| UGR de una luminaria frente a cálculo a mano | desviación 0,00 % |
| UGR de oficina con paneles opales (aprox. 3200 cd/m²) | 20,0 a 20,5 |
| Sombra bajo una mesa (sin reflexión) | 0 lx |
| Área de tarea sobre tablero frente a cálculo a mano | desviación 0,012 % |
| Conservación de la energía con mesa, armario y mampara | 99,6 % |
| Sala a partir de paredes, rectángulo 6 × 4 m, pared de 20 cm | 22,040 m² (exacto) |
| Sala a partir de paredes, forma en L | 47,040 m², 6 esquinas (exacto) |
| Pared abierta con un hueco | ninguna sala (detectado correctamente) |
| Tomar paredes de líneas dobles (30 cm y 12 cm) | salas de 36,480 m² y 22,912 m² (exacto) |
| Luminarias genéricas: flujo luminoso, ángulo de semivalor | exactamente como se indica |
| ZPF de Zumtobel (EULUMDAT dentro de XML) | nombre, referencia, potencia y flujo luminoso correctos |
| Paquete GLDF con LDT en la carpeta ldc | distribución leída correctamente |
| Vigilancia de Descargas | LDT y ZPF incorporados, PDF y descargas incompletas ignorados |

</details>

## Límites

- Salas con paredes verticales y techo plano, muebles como prismas (sin patas de mesa ni formas redondas).
- Todavía no incluido: ventanas y luz natural, techos inclinados, alumbrado de emergencia, tablas UGR según CIE 117 (método tabular).
- Las luminarias pequeñas de menos de 0,005 m² se calculan sin la corrección según CIE 232.
- Las tres luminarias genéricas son ejemplos, no productos reales.

## Imágenes

<table>
<tr>
<td width="50%"><img src="docs/5-wand-uebernommen.png" alt="Tomar una pared del plano"></td>
<td width="50%"><img src="docs/7-moebel-katalog.png" alt="Catálogo de muebles"></td>
</tr>
<tr>
<td align="center"><sub>Tomar una pared del plano</sub></td>
<td align="center"><sub>Catálogo de muebles</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/8-bibliothek-generisch.png" alt="Biblioteca de luminarias con luminarias genéricas"></td>
<td width="50%"><img src="docs/6-masseingabe.png" alt="Teclear medidas directamente"></td>
</tr>
<tr>
<td align="center"><sub>Biblioteca de luminarias</sub></td>
<td align="center"><sub>Teclear medidas</sub></td>
</tr>
</table>

## Desarrollo

```
npm install
npm run app      # compilar e iniciar con Electron
npm test         # comprobar el núcleo de cálculo
node tests/app-check.mjs <exe>   # comprobar la aplicación en su modo de prueba invisible (--lp-test)
npm run dist     # crear Setup.exe en %LOCALAPPDATA%\Lichtplaner-build
npm run icon     # volver a dibujar el icono del programa
```

Hecho con Electron, React, three.js, dxf-parser y LibreDWG (WebAssembly).

## Licencia

GPL-3.0-or-later, consulta [LICENSE](LICENSE). El lector de DWG incluido, LibreDWG (a través de `@mlightcad/libredwg-web`), está bajo la GPL-3.0.
