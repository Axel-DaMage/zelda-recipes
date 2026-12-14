<div align="center">

[English](../README.md) · **Español**

<img src="../public/branding/botw-logo.webp" alt="The Legend of Zelda: Breath of the Wild" height="110">
&nbsp;&nbsp;&nbsp;
<img src="../public/branding/totk-logo.webp" alt="The Legend of Zelda: Tears of the Kingdom" height="110">

# Zelda Recipes

**Una calculadora de cocina hecha por fans para _Breath of the Wild_ y _Tears of the Kingdom_**

[![Deploy](https://github.com/Axel-DaMage/zelda-recipes/actions/workflows/deploy.yml/badge.svg)](https://github.com/Axel-DaMage/zelda-recipes/actions/workflows/deploy.yml)
[![Demo en vivo](https://img.shields.io/badge/demo-en%20vivo-6fd67f)](https://axel-damage.github.io/zelda-recipes/)
[![Versión](https://img.shields.io/github/package-json/v/Axel-DaMage/zelda-recipes?color=6fd67f)](../package.json)
[![Licencia: GPL-3.0](https://img.shields.io/badge/licencia-GPL--3.0-6fd67f)](../LICENSE)
[![Idiomas](https://img.shields.io/badge/idiomas-7-6fd67f)](#características)

[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![i18next](https://img.shields.io/badge/i18next-powered-26A69A?logo=i18next&logoColor=white)](https://www.i18next.com)

### [Abrir la app — axel-damage.github.io/zelda-recipes](https://axel-damage.github.io/zelda-recipes/)

[Características](#características) ·
[Inicio rápido](#inicio-rápido) ·
[Scripts](#scripts-disponibles) ·
[Estructura del proyecto](#estructura-del-proyecto) ·
[Fuentes y atribución](#fuentes-de-datos-y-atribución) ·
[Historial de estrellas](#historial-de-estrellas)

</div>

---

## Características

- <img src="../.github/icons/pot.svg" width="16"> **Calculadora de cocina** — introduce los ingredientes que tienes en el juego y al instante verás todas las recetas que puedes cocinar, con los corazones que recuperan, el nivel de potencia del efecto y su duración.
- <img src="../.github/icons/book.svg" width="16"> **Recetario completo** — las **228 recetas de TotK** y las **219 de BotW**, construidas a partir de **251 ingredientes de TotK** y **149 de BotW**.
- <img src="../.github/icons/flask.svg" width="16"> **Mecánicas de cocina fieles al juego** — niveles de potencia de efectos, cálculo de duraciones (incluyendo el bonus de tiempo por material), elixires anclados por partes de monstruo y partes de dragón como potenciadores puros de duración.
- <img src="../.github/icons/search.svg" width="16"> **Descubrimiento inteligente** — coincidencia por tarjeta de receta y simulación de cocina libre, con filtros por efecto y categoría de ingrediente.
- <img src="../.github/icons/globe.svg" width="16"> **7 idiomas** — English, Español, Français, Deutsch, japonés, Português e Italiano, con detección automática del idioma del navegador y selector manual.
- <img src="../.github/icons/link.svg" width="16"> **Inventarios compartibles** — exporta e importa tu inventario completo como un hash en la URL; sin cuentas ni backend.
- <img src="../.github/icons/a11y.svg" width="16"> **Accesible por diseño** — navegación completa por teclado, roles y etiquetas ARIA, y una gestión del foco cuidada.
- <img src="../.github/icons/image.svg" width="16"> **Recursos optimizados** — iconos en alta resolución comprimidos a WebP para una carga rápida.
- <img src="../.github/icons/offline.svg" width="16"> **Cero backend** — sitio totalmente estático en GitHub Pages; los inventarios de cada juego se guardan en tu navegador.

## Inicio rápido

```sh
npm install
npm run dev        # arranca el servidor de desarrollo
npm run build      # comprobación de tipos + build de producción → dist/
npm run preview    # sirve el build de producción en local
```

Después abre la URL que imprime Vite (normalmente http://localhost:5173/zelda-recipes/).

## Scripts disponibles

| Comando                  | Qué hace                                                      |
| ------------------------ | ------------------------------------------------------------- |
| `npm run dev`            | Arranca el servidor de desarrollo de Vite con HMR             |
| `npm run build`          | Comprueba tipos (`tsc -b`) y genera el build de producción    |
| `npm run preview`        | Previsualiza el build de producción en local                  |
| `npm run lint`           | Ejecuta ESLint sobre todo el proyecto                         |
| `npm run verify:cooking` | Valida las reglas de cocina y las relaciones del dataset      |
| `npm run verify:share`   | Valida la codificación/decodificación de la URL de inventario |
| `npm run verify:i18n`    | Valida los archivos de idioma y la detección del navegador    |

Todos los scripts `verify:*`, junto con lint y build, también se ejecutan en CI en cada pull request y push a `main`.

## Estructura del proyecto

```
src/
├── components/       UI en React (panel de inventario, resultados, modal de receta…)
├── data/<game>/      ingredients.json + recipes.json por juego (botw, totk)
├── engine/           motor de reglas de cocina (cook.ts)
└── i18n/             configuración de i18next + JSON de locales por idioma
scripts/              generadores de datasets y scripts de verificación
public/               iconos WebP, recursos de marca, favicon
```

Los archivos de datos siguen el contrato descrito en [`scripts/SCHEMA.md`](../scripts/SCHEMA.md).

## Fuentes de datos y atribución

Los datos del juego se generan con los scripts de [`scripts/`](../scripts/) a partir de fuentes comunitarias: la Hyrule Compendium API, wikis de la comunidad y datasets de fans. Los iconos de objetos proceden de wikis comunitarias ([zeldawiki.wiki](https://zeldawiki.wiki), [Zelda Dungeon](https://www.zeldadungeon.net)) y datasets de fans. Consulta `scripts/` para ver los créditos completos.

Las imágenes del mapa (`public/maps/`): el render de la superficie de _Tears of the Kingdom_ y las coordenadas de objetos proceden de [lud99/totk-unexplored](https://github.com/lud99/totk-unexplored), verificados contra [vetyst/TotK-Banc-Data](https://github.com/vetyst/TotK-Banc-Data); el render del mapa de _Breath of the Wild_ y las coordenadas de ubicaciones con nombre proceden de [MrCheeze/botw-waypoint-map](https://github.com/MrCheeze/botw-waypoint-map). Generado con `scripts/build-map-data.mjs`, validado con `npm run verify:map`.

## Historial de estrellas

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=Axel-DaMage/zelda-recipes&type=Date)](https://star-history.com/#Axel-DaMage/zelda-recipes&Date)

</div>

## Aviso legal y licencia

Proyecto de fans no oficial. No afiliado, respaldado ni patrocinado por Nintendo. Todos los nombres, imágenes y datos de los juegos son propiedad de Nintendo.

El código está licenciado bajo [GPL-3.0](../LICENSE). Los datos e imágenes de los juegos siguen siendo propiedad de Nintendo y se utilizan aquí bajo la convención de proyectos de fans.

---

<div align="center">
<img src="../.github/icons/gem.svg" width="18" alt="">
<br>
<sub>Un proyecto de fans, hecho para fans.</sub>
</div>
