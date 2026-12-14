# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-14

First stable release — feature-complete cooking calculator for both games.

### Added

- Cooking calculator for _Breath of the Wild_ and _Tears of the Kingdom_: enter your in-game inventory and instantly see every recipe you can cook right now.
- Complete recipe book: 228 TotK and 219 BotW recipes built from 251 TotK and 149 BotW ingredients, including an elixirs section and a recipe detail modal.
- Faithful cooking mechanics: effect potency levels, duration calculations with per-material time bonuses, elixirs anchored by monster parts, and dragon parts as duration boosters.
- Recipe-card matching plus freeform cooking simulation, with filters by effect and ingredient category.
- Per-game inventories persisted locally in the browser; dual-game theming (BotW gold, TotK green).
- Inventory sharing via URL hash — export and import a full inventory as a link, with `verify:share` coverage.
- UI in 7 languages (English, Spanish, French, German, Japanese, Portuguese, Italian) with automatic browser-language detection, powered by i18next.
- Full Spanish dataset for BotW ingredient and recipe names.
- Accessibility pass: keyboard navigation, ARIA roles/labels and focus management.
- WebP-optimized, hi-res icon pipeline for ingredients and dishes.
- Legal modal and disclaimer for the fan-project status.
- CI on pull requests and pushes to `main` (lint, build, `verify:cooking`, `verify:share`, `verify:i18n`) plus GitHub Pages deployment via GitHub Actions.

### Fixed

- Cooking business rules, effect filtering and dataset relationship corrections.
- Hover compositing, image weight, loading performance and scroll UX.
- Carousel overlap and language dropdown z-index.
