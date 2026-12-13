import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EffectId, Game, GameData, Ingredient } from "../types";
import { cookableRecipes, suggestCook, type Inventory } from "../engine/cook";
import { ItemIcon } from "./Icon";
import type { RecipeRequirement } from "../types";

const fmtDuration = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return { m, s };
};

function reqText(
  req: RecipeRequirement,
  data: GameData,
  lang: "en" | "es",
): string {
  const byId = new Map(data.ingredients.map((i) => [i.id, i]));
  const label = (i?: Ingredient) => (i ? (i.name[lang] ?? i.name.en) : "?");
  const base = req.ingredient
    ? label(byId.get(req.ingredient))
    : req.anyOf
      ? req.anyOf.map((id) => label(byId.get(id))).join(" / ")
      : (req.category ?? "?");
  return req.qty > 1 ? `${base} ×${req.qty}` : base;
}

export function ResultsPanel({
  game,
  data,
  inventory,
}: {
  game: Game;
  data: GameData;
  inventory: Inventory;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as "en" | "es";
  const [effect, setEffect] = useState<EffectId | "all">("all");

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
        ? suggestCook(inventory, data, effect === "all" ? null : effect, 6)
        : [],
    [inventory, data, effect, hasItems],
  );

  const effectsInGame = [
    ...new Set(data.ingredients.map((i) => i.effect).filter(Boolean)),
  ] as EffectId[];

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

      {!hasItems && <p className="empty-note">{t("results.nothing")}</p>}

      {hasItems && (
        <div className="results-list">
          {filtered.map((r) => (
            <div className="recipe-card" key={r.id}>
              <ItemIcon icon={r.icon} game={game} alt={r.name.en} />
              <div className="info">
                <h3>
                  {r.num ? `#${r.num} ` : ""}
                  {r.name[lang] ?? r.name.en}
                </h3>
                <div className="meta">
                  {r.hearts != null && (
                    <span>{t("results.hearts", { count: r.hearts })}</span>
                  )}
                  {r.effect && (
                    <span className="badge">{t(`effect.${r.effect}`)}</span>
                  )}
                  <span className="badge">{r.method}</span>
                </div>
                <div className="ings">
                  {r.requirements.map((req, i) => (
                    <span key={i}>
                      {i > 0 && " · "}
                      {reqText(req, data, lang)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}

          {suggestions.length > 0 && (
            <>
              <h3 className="section-title">{t("results.suggestions")}</h3>
              <p className="empty-note" style={{ padding: 0 }}>
                {t("results.suggestionHint")}
              </p>
              {suggestions.map((s, i) => (
                <div className="recipe-card" key={`s${i}`}>
                  <div className="info">
                    <h3>{s.name[lang] ?? s.name.en}</h3>
                    <div className="meta">
                      <span>{t("results.hearts", { count: s.hearts })}</span>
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
                    <div className="ings">
                      {s.used
                        .map(
                          (u) =>
                            `${u.ingredient.name[lang] ?? u.ingredient.name.en}${u.qty > 1 ? ` ×${u.qty}` : ""}`,
                        )
                        .join(" · ")}
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </section>
  );
}
