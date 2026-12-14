<div align="center">

**English** · [Español](docs/README.es.md)

<img src="public/branding/botw-logo.webp" alt="The Legend of Zelda: Breath of the Wild" height="110">
&nbsp;&nbsp;&nbsp;
<img src="public/branding/totk-logo.webp" alt="The Legend of Zelda: Tears of the Kingdom" height="110">

# Zelda Recipes

**A fan-made cooking calculator for _Breath of the Wild_ & _Tears of the Kingdom_**

[![Deploy](https://github.com/Axel-DaMage/zelda-recipes/actions/workflows/deploy.yml/badge.svg)](https://github.com/Axel-DaMage/zelda-recipes/actions/workflows/deploy.yml)
[![Live Demo](https://img.shields.io/badge/demo-live-6fd67f)](https://axel-damage.github.io/zelda-recipes/)
[![Version](https://img.shields.io/github/package-json/v/Axel-DaMage/zelda-recipes?color=6fd67f)](package.json)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-6fd67f)](LICENSE)
[![Languages](https://img.shields.io/badge/languages-7-6fd67f)](#features)

[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![i18next](https://img.shields.io/badge/i18next-powered-26A69A?logo=i18next&logoColor=white)](https://www.i18next.com)

### [Launch the app — axel-damage.github.io/zelda-recipes](https://axel-damage.github.io/zelda-recipes/)

[Features](#features) ·
[Quick Start](#quick-start) ·
[Scripts](#available-scripts) ·
[Project Structure](#project-structure) ·
[Data & Attribution](#data-sources--attribution) ·
[Star History](#star-history)

</div>

---

## Features

- <img src=".github/icons/pot.svg" width="16"> **Cooking calculator** — enter the ingredients you have in-game and instantly see every recipe you can cook right now, with hearts recovered, effect potency level and duration.
- <img src=".github/icons/book.svg" width="16"> **Complete recipe book** — all **228 TotK** and **219 BotW** recipes, built from **251 TotK** and **149 BotW** ingredients.
- <img src=".github/icons/flask.svg" width="16"> **Faithful cooking mechanics** — effect potency tiers, duration calculations (including per-material time bonuses), elixirs anchored by monster parts, and dragon parts as pure duration boosters.
- <img src=".github/icons/search.svg" width="16"> **Smart discovery** — recipe-card matching plus freeform cooking simulation, with filters by effect and ingredient category.
- <img src=".github/icons/globe.svg" width="16"> **7 languages** — English, Español, Français, Deutsch, Japanese, Português and Italiano, with automatic browser-language detection and a manual switcher.
- <img src=".github/icons/link.svg" width="16"> **Shareable inventories** — export and import your full inventory as a URL hash; no accounts, no backend.
- <img src=".github/icons/a11y.svg" width="16"> **Accessible by design** — full keyboard navigation, ARIA roles and labels, and deliberate focus management.
- <img src=".github/icons/image.svg" width="16"> **Optimized assets** — hi-res icons compressed to WebP for fast loading.
- <img src=".github/icons/offline.svg" width="16"> **Zero backend** — fully static site on GitHub Pages; per-game inventories persist in your browser.

## Quick Start

```sh
npm install
npm run dev        # start the dev server
npm run build      # type-check + production build → dist/
npm run preview    # serve the production build locally
```

Then open the URL Vite prints (usually http://localhost:5173/zelda-recipes/).

## Available Scripts

| Command                  | What it does                                         |
| ------------------------ | ---------------------------------------------------- |
| `npm run dev`            | Start the Vite dev server with HMR                   |
| `npm run build`          | Type-check (`tsc -b`) and build for production       |
| `npm run preview`        | Preview the production build locally                 |
| `npm run lint`           | Run ESLint over the whole project                    |
| `npm run verify:cooking` | Validate cooking rules and dataset relationships     |
| `npm run verify:share`   | Validate the inventory share-URL encoding/decoding   |
| `npm run verify:i18n`    | Validate locale files and browser-language detection |
| `npm run verify:map`     | Validate map data, coordinates and region coverage   |

All `verify:*` scripts plus lint and build also run in CI on every pull request and push to `main`.

## Project Structure

```
src/
├── components/       React UI (inventory panel, results, recipe modal…)
├── data/<game>/      ingredients.json + recipes.json per game (botw, totk)
├── engine/           cooking rules engine (cook.ts)
└── i18n/             i18next setup + per-language locale JSONs
scripts/              dataset generators and verification scripts
public/               WebP icons, branding assets, favicon
```

Data files conform to the contract described in [`scripts/SCHEMA.md`](scripts/SCHEMA.md).

## Data Sources & Attribution

Game data is generated by the scripts in [`scripts/`](scripts/) from community sources — the Hyrule Compendium API, community wikis and fan datasets. Item icons are sourced from community wikis ([zeldawiki.wiki](https://zeldawiki.wiki), [Zelda Dungeon](https://www.zeldadungeon.net)) and fan datasets. See `scripts/` for full credits.

Map imagery (`public/maps/`): the _Tears of the Kingdom_ surface map render and object coordinates come from [lud99/totk-unexplored](https://github.com/lud99/totk-unexplored), cross-checked against [vetyst/TotK-Banc-Data](https://github.com/vetyst/TotK-Banc-Data); the _Breath of the Wild_ map render and named-location coordinates come from [MrCheeze/botw-waypoint-map](https://github.com/MrCheeze/botw-waypoint-map). Generated via `scripts/build-map-data.mjs`, validated by `npm run verify:map`.

## Star History

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=Axel-DaMage/zelda-recipes&type=Date)](https://star-history.com/#Axel-DaMage/zelda-recipes&Date)

</div>

## Disclaimer & License

_The Legend of Zelda_, _Breath of the Wild_ and _Tears of the Kingdom_ are trademarks of Nintendo. This is a fan-made project, not affiliated with or endorsed by Nintendo.

Source code is released under the [GPL-3.0 License](LICENSE). Game data and icon assets belong to their respective owners and are used here under fair use for a non-commercial fan project.

---

<div align="center">
<img src=".github/icons/gem.svg" width="18" alt="">
<br>
<sub>A fan project, made for fans.</sub>
</div>
