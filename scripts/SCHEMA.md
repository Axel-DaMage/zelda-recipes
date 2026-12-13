# Data contract for ingestion workers

Each game produces `src/data/<game>/ingredients.json` and `src/data/<game>/recipes.json`
conforming to the TypeScript types in `src/types.ts` (GameData). Read that file first.

- `id` = lowercase kebab-case slug of English name.
- `ingredients.json`: one entry per cookable item. `effect` uses the EffectId enum
  (map game effect names: LifeMaxUp→hearty, StaminaRecover→energizing, ExStaminaMaxUp→enduring,
  ResistHot→chilly, ResistCold→spicy, ResistElectric→electro, DefenceUp→tough,
  AttackUp→mighty, Quietness→sneaky, MovingSpeed→hasty, LifeRepair→gloomy,
  Fireproof→fireproof, and totk-only: SlipResistance→sticky, Luminous→bright, MiasmaGuard→warding).
- `recipes.json`: dish cards. `requirements` may use `ingredient` (exact id),
  `category`, or `anyOf` (list of ids). qty defaults to 1.
- Keep numbers faithful to sources; omit unknown optional fields.
- Spanish names: fill `name.es` when your source has them, otherwise omit.
