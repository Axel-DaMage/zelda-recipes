# Data contract for ingestion workers

Each game produces `src/data/<game>/ingredients.json` and `src/data/<game>/recipes.json`
conforming to the TypeScript types in `src/types.ts` (GameData). Read that file first.

- `id` = lowercase kebab-case slug of English name.
- `ingredients.json`: one entry per cookable item. `effect` uses the EffectId enum
  (map game effect names: LifeMaxUp→hearty, StaminaRecover→energizing, ExStaminaMaxUp→enduring,
  ResistHot→chilly, ResistCold→spicy, ResistElectric→electro, DefenceUp→tough,
  AttackUp→mighty, Quietness→sneaky, MovingSpeed→hasty, LifeRepair→gloomy,
  Fireproof→fireproof, and totk-only: SlipResistance→sticky, Luminous→bright, MiasmaGuard→warding, SwimSpeedUp→rapid, AttackUpHot→scorching, AttackUpCold→biting, AttackUpThunderstorm→stormy).
- `recipes.json`: dish cards. `requirements` may use `ingredient` (exact id),
  `category`, or `anyOf` (list of ids). qty defaults to 1. Set `distinct: true`
  when repeated slots must be different material types (copious dishes); use a
  shared `distinctKey` when distinctness spans multiple requirement slots
  (for example Fruitcake's two fruit slots).
- `ingredients.json` optional `duration` is the bonus above the universal
  30-second-per-material contribution, matching the datamined cooking effect
  time boost. Thus a monster fang with total contribution 1:50 is stored as 80.
  Dragon parts are duration boosters and must not be categorized as monster
  parts (they cannot anchor elixirs).
- Keep numbers faithful to sources; omit unknown optional fields.
- Spanish names: fill `name.es` when your source has them, otherwise omit.
