import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EffectId, Game, GameData, Recipe } from "../types";
import {
  buildPicks,
  cookableRecipes,
  simulateCook,
  suggestCook,
  type Inventory,
} from "../engine/cook";
import { Hearts } from "./Hearts";
import { RecipeModal, type RecipeDetail } from "./RecipeModal";
import { ItemIcon } from "./Icon";
import type { RecipeRequirement } from "../types";

const fmtDuration = (sec: number) => ({ m: Math.floor(sec / 60), s: sec % 60 });

function reqIconId(req: RecipeRequirement, data: GameData): string | null {
  if (req.ingredient) return req.ingredient;
  const pool =
    req.anyOf ??
    data.ingredients
      .filter((i) => i.category === req.category && i.cookable)
      .map((i) => i.id);
  return pool[0] ?? null;
}

function Carousel({
  children,
  resetKey,
}: {
  children: React.ReactNode;
  resetKey?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) =>
    ref.current?.scrollBy({ left: dir * 360, behavior: "smooth" });
  useEffect(() => {
    ref.current?.scrollTo({ left: 0, behavior: "instant" as ScrollBehavior });
  }, [resetKey]);
  return (
    <div className="carousel-wrap">
      <button
        className="carousel-btn prev"
        onClick={() => scroll(-1)}
        aria-label="previous"
      >
        ‹
      </button>
      <div className="carousel" ref={ref}>
        {children}
      </div>
      <button
        className="carousel-btn next"
        onClick={() => scroll(1)}
        aria-label="next"
      >
        ›
      </button>
    </div>
  );
}

export function ResultsPanel({
  game,
  data,
  inventory,
  onQuickAdd,
}: {
  game: Game;
  data: GameData;
  inventory: Inventory;
  onQuickAdd: (picks: Inventory) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as "en" | "es";
  const [effect, setEffect] = useState<EffectId | "all">("all");
  const [selected, setSelected] = useState<RecipeDetail | null>(null);
  const heroIcon = useMemo(() => {
    const pool =
      game === "totk"
        ? [
            "cookset.png",
            "dubious-food.png",
            "rock-hard-food.png",
            "monster-cake.png",
            "monster-curry.png",
            "dark-curry.png",
            "fairy-tonic.png",
            "campfire-egg.png",
            "hateno-cheese.png",
            "cheesecake.png",
            "steamed-mushrooms.png",
            "elixir.png",
          ]
        : [
            "meat-skewer.png",
            "dubious-food.png",
            "rock-hard-food.png",
            "monster-cake.png",
            "monster-curry.png",
            "fairy.png",
            "campfire-egg.png",
            "baked-apple.png",
            "curry-rice.png",
            "steamed-mushrooms.png",
            "fruitcake.png",
            "elixir.png",
          ];
    return pool[Math.floor(Math.random() * pool.length)];
  }, [game]);
  const byId = useMemo(
    () => new Map(data.ingredients.map((i) => [i.id, i])),
    [data],
  );

  const hasItems = Object.values(inventory).some((n) => n > 0);
  const recipes = useMemo(
    () => cookableRecipes(data, inventory),
    [data, inventory],
  );
  const filtered = recipes.filter(
    (r) =>
      effect === "all" ||
      r.effect === effect ||
      (effect === "none" && !r.effect),
  );
  const suggestions = useMemo(
    () =>
      hasItems
        ? suggestCook(inventory, data, effect === "all" ? null : effect, 8)
        : [],
    [inventory, data, effect, hasItems],
  );

  const ownedCritters = data.ingredients.filter(
    (i) => i.critter && i.cookable && (inventory[i.id] ?? 0) > 0,
  );
  const ownedMonsterParts = data.ingredients.filter(
    (i) => i.category === "monster" && i.cookable && (inventory[i.id] ?? 0) > 0,
  );
  const elixirs =
    ownedCritters.length && ownedMonsterParts.length
      ? ownedCritters.map((c) => ({
          critter: c,
          part: ownedMonsterParts[0],
          result: simulateCook(
            [
              { id: c.id, qty: 1 },
              { id: ownedMonsterParts[0].id, qty: 1 },
            ],
            data,
          ),
        }))
      : [];

  const effectsInGame = [
    ...new Set(data.ingredients.map((i) => i.effect).filter(Boolean)),
  ] as EffectId[];

  const detailFor = (r: Recipe): RecipeDetail => ({
    title: r.name[lang] ?? r.name.en,
    icon: r.icon ?? byId.get(reqIconId(r.requirements[0], data) ?? "")?.icon,
    hearts: r.hearts,
    hearty: r.effect === "hearty",
    effect: r.effect,
    num: r.num,
    method: r.method,
    description: r.description?.[lang] ?? r.description?.en,
    ingredients: r.requirements.map((req) => {
      const id = reqIconId(req, data);
      const ing = id ? byId.get(id) : undefined;
      return {
        icon: ing?.icon,
        label: req.ingredient
          ? (ing?.name[lang] ?? ing?.name.en ?? req.ingredient)
          : req.anyOf
            ? req.anyOf
                .slice(0, 4)
                .map(
                  (x) => byId.get(x)?.name[lang] ?? byId.get(x)?.name.en ?? x,
                )
                .join(" / ")
            : t(`category.${req.category}`),
        qty: req.qty,
      };
    }),
  });

  const chips = (r: Recipe) =>
    r.requirements.map((req, i) => {
      const id = reqIconId(req, data);
      const ing = id ? byId.get(id) : undefined;
      const label = req.ingredient
        ? (ing?.name[lang] ?? ing?.name.en ?? req.ingredient)
        : req.anyOf
          ? "Any: " +
            req.anyOf
              .slice(0, 3)
              .map((x) => byId.get(x)?.name.en ?? x)
              .join("/")
          : (t(`category.${req.category}`) as string);
      return (
        <span key={i} title={`${label}${req.qty > 1 ? ` ×${req.qty}` : ""}`}>
          <ItemIcon icon={ing?.icon} game={game} alt={label} />
        </span>
      );
    });

  return (
    <section className="panel">
      <h2>{t("results.title")}</h2>
      <div className="toolbar">
        <select
          value={effect}
          onChange={(e) => setEffect(e.target.value as EffectId | "all")}
        >
          <option value="all">{t("filters.allEffects")}</option>
          <option value="none">{t("effect.none")}</option>
          {effectsInGame.map((e) => (
            <option key={e} value={e}>
              {t(`effect.${e}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="scroll-area">
        {filtered.length === 0 && (
          <>
            <div className="empty-state">
              <div className="empty-hero">
                <ItemIcon icon={heroIcon} game={game} alt="cooking" />
              </div>
              <h3 className="empty-title">{t("results.emptyTitle")}</h3>
              <p className="empty-note">{t("results.nothing")}</p>
              <h3 className="section-title">{t("results.quickAdd")}</h3>
              <div className="quick-add">
                {(
                  [
                    "hearty",
                    "energizing",
                    "enduring",
                    "mighty",
                    "tough",
                    "hasty",
                    "sneaky",
                    "spicy",
                    "chilly",
                    "electro",
                    "gloomy",
                    "warding",
                  ] as const
                ).map((eff) => {
                  const pool = data.ingredients.filter(
                    (i) => i.effect === eff && i.cookable,
                  );
                  if (!pool.length) return null;
                  return (
                    <button
                      key={eff}
                      className="badge"
                      onClick={() => {
                        const picks: Inventory = {};
                        const shuffled = [...pool]
                          .sort(() => Math.random() - 0.5)
                          .slice(0, 3);
                        for (const i of shuffled) picks[i.id] = 3;
                        onQuickAdd(picks);
                      }}
                    >
                      + {t(`effect.${eff}`)}
                    </button>
                  );
                })}
                <button
                  className="badge"
                  onClick={() => {
                    const pots = data.recipes.filter((r) => r.method === "pot");
                    const r = pots[Math.floor(Math.random() * pots.length)];
                    const unlimited: Inventory = {};
                    for (const i of data.ingredients)
                      if (i.cookable) unlimited[i.id] = 99;
                    const picks = buildPicks(r, unlimited, data);
                    if (picks) onQuickAdd(picks);
                  }}
                >
                  🎲 {t("results.random")}
                </button>
              </div>
            </div>
          </>
        )}

        {filtered.length > 0 && (
          <Carousel>
            {filtered.map((r) => (
              <div
                className="dish-card clickable"
                key={r.id}
                onClick={() => setSelected(detailFor(r))}
              >
                <ItemIcon
                  icon={
                    r.icon ??
                    byId.get(reqIconId(r.requirements[0], data) ?? "")?.icon
                  }
                  game={game}
                  alt={r.name.en}
                />
                <h3>{r.name[lang] ?? r.name.en}</h3>
                <div className="meta">
                  {r.hearts != null && (
                    <Hearts value={r.hearts} hearty={r.effect === "hearty"} />
                  )}
                  {r.effect && (
                    <span className="badge">{t(`effect.${r.effect}`)}</span>
                  )}
                  {r.method !== "pot" && (
                    <span className="badge">{r.method}</span>
                  )}
                </div>
                <div className="ing-chips">{chips(r)}</div>
              </div>
            ))}
          </Carousel>
        )}

        {hasItems && filtered.length === 0 && (
          <p className="empty-note">{t("results.tryOther")}</p>
        )}

        {elixirs.length > 0 && (
          <>
            <h3 className="section-title">{t("results.elixirs")}</h3>
            <Carousel>
              {elixirs.map(({ critter, part, result }, i) => (
                <div
                  className="dish-card clickable"
                  key={`e${i}`}
                  onClick={() =>
                    setSelected({
                      title: result.name[lang] ?? result.name.en,
                      icon: "elixir.png",
                      hearts: result.hearts > 0 ? result.hearts : undefined,
                      hearty: result.effect === "hearty",
                      effect: result.effect,
                      effectLevel: result.effectLevel,
                      duration: result.duration,
                      description:
                        result.recipe?.description?.[lang] ??
                        result.recipe?.description?.en,
                      ingredients: [
                        {
                          icon: critter.icon,
                          label: critter.name[lang] ?? critter.name.en,
                          qty: 1,
                        },
                        {
                          icon: part.icon,
                          label: `${part.name[lang] ?? part.name.en} (${t("results.anyMonster")})`,
                          qty: 1,
                        },
                      ],
                    })
                  }
                >
                  <ItemIcon
                    icon="elixir.png"
                    game={game}
                    alt={result.name.en}
                  />
                  <h3>{result.name[lang] ?? result.name.en}</h3>
                  <div className="meta">
                    {result.hearts > 0 && <Hearts value={result.hearts} />}
                    {result.effect && (
                      <span className="badge">
                        {t(`effect.${result.effect}`)}{" "}
                        {t("results.level", { level: result.effectLevel })}
                      </span>
                    )}
                    {result.duration > 0 && (
                      <span>
                        {t("results.duration", {
                          min: fmtDuration(result.duration).m,
                          sec: fmtDuration(result.duration).s,
                        })}
                      </span>
                    )}
                  </div>
                  <div className="ing-chips">
                    <span title={critter.name[lang] ?? critter.name.en}>
                      <ItemIcon
                        icon={critter.icon}
                        game={game}
                        alt={critter.name.en}
                      />
                    </span>
                    <span
                      title={`${part.name[lang] ?? part.name.en} (${t("results.anyMonster")})`}
                    >
                      <ItemIcon
                        icon={part.icon}
                        game={game}
                        alt={part.name.en}
                      />
                    </span>
                  </div>
                </div>
              ))}
            </Carousel>
          </>
        )}

        {suggestions.length > 0 && (
          <>
            <h3 className="section-title">{t("results.suggestions")}</h3>
            <p
              className="empty-note"
              style={{ padding: 0, margin: "0 0 0.3rem" }}
            >
              {t("results.suggestionHint")}
            </p>
            <Carousel>
              {suggestions.map((s, i) => (
                <div
                  className="dish-card clickable"
                  key={`s${i}`}
                  onClick={() =>
                    setSelected({
                      title: s.name[lang] ?? s.name.en,
                      icon: s.recipe?.icon ?? s.used[0]?.ingredient.icon,
                      hearts: s.hearts,
                      hearty: s.effect === "hearty",
                      effect: s.effect,
                      effectLevel: s.effectLevel,
                      duration: s.duration,
                      ingredients: s.used.map((u) => ({
                        icon: u.ingredient.icon,
                        label: u.ingredient.name[lang] ?? u.ingredient.name.en,
                        qty: u.qty,
                      })),
                    })
                  }
                >
                  <ItemIcon
                    icon={s.recipe?.icon ?? s.used[0]?.ingredient.icon}
                    game={game}
                    alt={s.name.en}
                  />
                  <h3>{s.name[lang] ?? s.name.en}</h3>
                  <div className="meta">
                    <Hearts value={s.hearts} hearty={s.effect === "hearty"} />
                    {s.effect && (
                      <span className="badge">
                        {t(`effect.${s.effect}`)}{" "}
                        {t("results.level", { level: s.effectLevel })}
                      </span>
                    )}
                    {s.duration > 0 && (
                      <span>
                        {t("results.duration", {
                          min: fmtDuration(s.duration).m,
                          sec: fmtDuration(s.duration).s,
                        })}
                      </span>
                    )}
                  </div>
                  <div className="ing-chips">
                    {s.used.map((u, j) => (
                      <span
                        key={j}
                        title={`${u.ingredient.name[lang] ?? u.ingredient.name.en} ×${u.qty}`}
                      >
                        <ItemIcon
                          icon={u.ingredient.icon}
                          game={game}
                          alt={u.ingredient.name.en}
                        />
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </Carousel>
          </>
        )}
      </div>
      <RecipeModal
        game={game}
        detail={selected}
        onClose={() => setSelected(null)}
      />
    </section>
  );
}
