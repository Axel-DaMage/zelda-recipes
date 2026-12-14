#!/usr/bin/env node
/** Regression checks for the cooking engine and generated datasets. */
import {
  simulateCook,
  buildPicks,
  brewElixirs,
  cookableRecipes,
  maxEffectLevel,
} from "../src/engine/cook.ts";
import ingredientsT from "../src/data/totk/ingredients.json" with { type: "json" };
import recipesT from "../src/data/totk/recipes.json" with { type: "json" };
import ingredientsB from "../src/data/botw/ingredients.json" with { type: "json" };
import recipesB from "../src/data/botw/recipes.json" with { type: "json" };

let passed = 0;
const failures = [];
function check(name, condition, detail = "") {
  if (condition) passed++;
  else failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
}
function cook(data, entries) {
  return simulateCook(
    entries.map(([id, qty]) => ({ id, qty })),
    data,
  );
}
function cookPicks(data, picks) {
  return cook(data, Object.entries(picks));
}

const totk = { ingredients: ingredientsT, recipes: recipesT };
const botw = { ingredients: ingredientsB, recipes: recipesB };

// Core timed-effect math.
let r = cook(totk, [
  ["raw-meat", 1],
  ["mighty-bananas", 4],
]);
check(
  "4 mighty bananas + meat is level 3 Mighty Meat Skewer",
  r.effect === "mighty" &&
    r.effectLevel === 3 &&
    r.recipe?.id === "meat-skewer",
  `${r.name.en} lv${r.effectLevel}`,
);
check(
  "base timed duration is 3:50 for that pot",
  r.duration === 230,
  `${r.duration}s`,
);
r = cook(totk, [["mighty-bananas", 5]]);
check(
  "five effect materials extend duration to 4:10",
  r.duration === 250,
  `${r.duration}s`,
);
r = cook(totk, [
  ["mighty-bananas", 4],
  ["light-dragons-horn", 1],
]);
check(
  "dragon horn reaches the 30:00 cap",
  r.effect === "mighty" && r.duration === 1800,
  `${r.duration}s`,
);
r = cook(totk, [
  ["mighty-bananas", 3],
  ["swift-carrot", 2],
]);
check(
  "mixed meal effects cancel",
  r.effect === null && r.effectLevel === 0,
  `${r.effect}`,
);

// Maximum-level rules.
r = cook(totk, [["sunshroom", 5]]);
check(
  "spicy caps at level 2",
  r.effect === "spicy" && r.effectLevel === 2 && maxEffectLevel("spicy") === 2,
  `lv${r.effectLevel}`,
);
r = cook(totk, [["chillshroom", 5]]);
check(
  "chilly caps at level 2",
  r.effect === "chilly" &&
    r.effectLevel === 2 &&
    maxEffectLevel("chilly") === 2,
  `lv${r.effectLevel}`,
);
r = cook(totk, [
  ["smotherwing-butterfly", 4],
  ["bokoblin-fang", 1],
]);
check(
  "fireproof caps at level 2",
  r.effect === "fireproof" &&
    r.effectLevel === 2 &&
    maxEffectLevel("fireproof") === 2,
  `lv${r.effectLevel}`,
);

// TotK elemental/swim fruit effects.
r = cook(totk, [["splash-fruit", 5]]);
check(
  "five splash fruit give swim speed level 1 for 10:00",
  r.effect === "rapid" && r.effectLevel === 1 && r.duration === 600,
  `${r.effect} lv${r.effectLevel} ${r.duration}s`,
);
r = cook(totk, [["fire-fruit", 5]]);
check(
  "five fire fruit give hot-weather attack level 1 for 5:00",
  r.effect === "scorching" && r.effectLevel === 1 && r.duration === 300,
  `${r.effect} lv${r.effectLevel} ${r.duration}s`,
);
r = cook(totk, [
  ["fire-fruit", 1],
  ["ice-fruit", 1],
]);
check(
  "mixed elemental fruit effects cancel",
  r.effect === null && r.effectLevel === 0,
  `${r.effect}`,
);
r = cook(totk, [
  ["splash-fruit", 4],
  ["light-dragons-horn", 1],
]);
check(
  "dragon horn extends swim speed to the 30:00 cap",
  r.effect === "rapid" && r.duration === 1800,
  `${r.duration}s`,
);

// Elixir composition rules.
r = cook(totk, [
  ["bladed-rhino-beetle", 1],
  ["bokoblin-fang", 1],
]);
check(
  "critter + monster part creates an elixir",
  r.kind === "elixir" && r.effect === "mighty",
  `${r.kind}`,
);
check(
  "mid-grade monster fang contributes 1:10 over the critter baseline",
  r.duration === 160,
  `${r.duration}s`,
);
r = cook(totk, [
  ["bladed-rhino-beetle", 1],
  ["light-dragons-horn", 1],
]);
check("dragon parts do not anchor elixirs", r.kind !== "elixir", `${r.kind}`);
r = cook(totk, [
  ["bokoblin-fang", 1],
  ["horriblin-horn", 1],
]);
check(
  "monster parts without critters do not create elixirs",
  r.kind !== "elixir",
  `${r.kind}`,
);
r = cook(totk, [
  ["bladed-rhino-beetle", 1],
  ["bokoblin-fang", 1],
  ["swift-carrot", 1],
]);
check(
  "mixed-effect elixir inputs become dubious food",
  r.kind === "dubious" && r.effect === null,
  `${r.kind}/${r.effect}`,
);

// Rock-hard precedence and inert materials.
r = cook(totk, [
  ["amber", 1],
  ["mighty-bananas", 4],
]);
check(
  "ore spoils the whole pot as rock-hard food",
  r.kind === "rock-hard" &&
    r.effect === null &&
    r.duration === 0 &&
    r.hearts === 0.25,
  `${r.kind}/${r.effect}/${r.hearts}`,
);
r = cook(totk, [
  ["wood", 1],
  ["bladed-rhino-beetle", 1],
  ["bokoblin-fang", 1],
]);
check(
  "wood takes rock-hard precedence over elixir inputs",
  r.kind === "rock-hard",
  `${r.kind}`,
);

// Exact recipe variants can reach their real maximum level with compatible fillers.
const unlimitedT = Object.fromEntries(ingredientsT.map((i) => [i.id, 99]));
for (const [id, level] of [
  ["meat-skewer", 3],
  ["fried-bananas", 3],
  ["fruitcake", 2],
  ["omelet", 3],
]) {
  const recipe = recipesT.find((x) => x.id === id);
  const picks = buildPicks(recipe, unlimitedT, totk, "mighty");
  const out = picks && cookPicks(totk, picks);
  check(
    `${id} instantiates as mighty level ${level}`,
    !!out &&
      out.recipe?.id === id &&
      out.effect === "mighty" &&
      out.effectLevel === level,
    out ? `${out.name.en} lv${out.effectLevel}` : "no picks",
  );
}

// Distinctness constraints.
const copious = recipesT.find((x) => x.id === "copious-fried-wild-greens");
const oneVeggie = Object.fromEntries(
  ingredientsT
    .filter((i) => i.category === "vegetable")
    .slice(0, 1)
    .map((i) => [i.id, 99]),
);
const fourVeggies = Object.fromEntries(
  ingredientsT
    .filter((i) => i.category === "vegetable")
    .slice(0, 4)
    .map((i) => [i.id, 1]),
);
check(
  "copious greens reject repeated single-type materials",
  buildPicks(copious, oneVeggie, totk) === null,
);
check(
  "copious greens accept four distinct types",
  buildPicks(copious, fourVeggies, totk) !== null,
);
const fruitcake = recipesT.find((x) => x.id === "fruitcake");
check(
  "fruitcake rejects duplicate apples across fruit slots",
  buildPicks(
    fruitcake,
    { apple: 2, "tabantha-wheat": 1, "cane-sugar": 1 },
    totk,
  ) === null,
);
check(
  "fruitcake accepts two distinct fruits",
  buildPicks(
    fruitcake,
    { apple: 1, wildberry: 1, "tabantha-wheat": 1, "cane-sugar": 1 },
    totk,
  ) !== null,
);

const fruitcakeB = recipesB.find((x) => x.id === "fruitcake");
check(
  "botw fruitcake also enforces distinct shared fruit slots",
  buildPicks(
    fruitcakeB,
    { apple: 2, "tabantha-wheat": 1, "cane-sugar": 1 },
    botw,
  ) === null &&
    buildPicks(
      fruitcakeB,
      { apple: 1, wildberry: 1, "tabantha-wheat": 1, "cane-sugar": 1 },
      botw,
    ) !== null,
);

// Desired-effect instantiation scan: any card admitted by the filter must
// simulate back to the same recipe and the requested effect.
for (const [label, data, ingredients] of [
  ["totk", totk, ingredientsT],
  ["botw", botw, ingredientsB],
]) {
  const unlimited = Object.fromEntries(ingredients.map((i) => [i.id, 99]));
  const effects = [
    ...new Set(ingredients.map((i) => i.effect).filter(Boolean)),
  ];
  let valid = 0;
  const mismatches = [];
  for (const effect of effects) {
    for (const recipe of data.recipes.filter((x) => x.method === "pot")) {
      const picks = buildPicks(recipe, unlimited, data, effect);
      if (!picks) continue;
      const out = cookPicks(data, picks);
      if (out.kind !== "meal" || out.recipe?.id !== recipe.id) continue;
      valid++;
      if (out.effect !== effect) mismatches.push(`${recipe.id}:${out.effect}`);
    }
  }
  check(
    `${label} effect-filter scan has no mismatches`,
    mismatches.length === 0,
    mismatches.slice(0, 5).join(","),
  );
  console.log(`${label}: scanned ${valid} valid effect/recipe instantiations`);

  const cookable = cookableRecipes(data, unlimited);
  check(
    `${label} full inventory can cook every recipe`,
    cookable.length === data.recipes.length,
    `${cookable.length}/${data.recipes.length}`,
  );

  const ids = new Set(ingredients.map((i) => i.id));
  const missing = [];
  for (const recipe of data.recipes) {
    for (const req of recipe.requirements) {
      for (const id of [req.ingredient, ...(req.anyOf ?? [])].filter(Boolean)) {
        if (!ids.has(id)) missing.push(`${recipe.id}:${id}`);
      }
    }
  }
  check(
    `${label} recipe ingredient references resolve`,
    missing.length === 0,
    missing.slice(0, 5).join(","),
  );
  check(
    `${label} dragon parts are not categorized as monster parts`,
    !ingredients.some(
      (i) => i.id.includes("dragon") && i.category === "monster",
    ),
  );
  check(
    `${label} frozen dishes carry chilly data`,
    data.recipes
      .filter((x) => x.method === "freeze")
      .every((x) => x.effect === "chilly"),
  );
}

// Elixir optimizer output obey the same composition and filter rules.
const elixirs = brewElixirs(unlimitedT, totk, "mighty", 8);
check(
  "mighty elixir optimizer returns only mighty elixirs",
  elixirs.length > 0 &&
    elixirs.every((e) => e.kind === "elixir" && e.effect === "mighty"),
  `${elixirs.length}`,
);
check(
  "optimizer elixirs contain a critter and a real monster part",
  elixirs.every(
    (e) =>
      e.used.some((u) => u.ingredient.critter) &&
      e.used.some((u) => u.ingredient.category === "monster"),
  ),
);

if (failures.length) {
  console.error(`\n${failures.length} cooking-rule checks failed:`);
  for (const failure of failures) console.error(" -", failure);
  process.exit(1);
}
console.log(`\n${passed} cooking-rule checks passed`);
