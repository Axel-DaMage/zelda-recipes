import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Game, Ingredient, IngredientCategory } from "../types";
import type { Inventory } from "../engine/cook";
import { ItemIcon } from "./Icon";

export function InventoryPanel({
  game,
  ingredients,
  inventory,
  onChange,
}: {
  game: Game;
  ingredients: Ingredient[];
  inventory: Inventory;
  onChange: (inv: Inventory) => void;
}) {
  const { t, i18n } = useTranslation();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<IngredientCategory | "all">("all");

  const lang = i18n.language as "en" | "es";
  const name = (i: Ingredient) => i.name[lang] ?? i.name.en;

  const filtered = useMemo(() => {
    const name = (i: Ingredient) => i.name[lang] ?? i.name.en;
    const needle = q.trim().toLowerCase();
    return ingredients.filter(
      (i) =>
        (cat === "all" || i.category === cat) &&
        (!needle ||
          name(i).toLowerCase().includes(needle) ||
          i.name.en.toLowerCase().includes(needle)),
    );
  }, [ingredients, q, cat, lang]);

  const ownedCount = Object.values(inventory).filter((n) => n > 0).length;

  const set = (id: string, qty: number) => {
    const next = { ...inventory };
    if (qty <= 0) delete next[id];
    else next[id] = Math.min(qty, 999);
    onChange(next);
  };

  const cats = [...new Set(ingredients.map((i) => i.category))];

  return (
    <section className="panel">
      <h2>
        {t("inventory.title")} ·{" "}
        {ownedCount > 0 && t("inventory.items", { count: ownedCount })}
      </h2>
      <div className="toolbar">
        <input
          type="search"
          placeholder={t("inventory.search")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          value={cat}
          onChange={(e) => setCat(e.target.value as IngredientCategory | "all")}
        >
          <option value="all">{t("filters.allCategories")}</option>
          {cats.map((c) => (
            <option key={c} value={c}>
              {t(`category.${c}`)}
            </option>
          ))}
        </select>
        <button
          className="badge"
          onClick={() => {
            const next: Inventory = {};
            for (const ing of ingredients) next[ing.id] = 99;
            onChange(next);
          }}
        >
          {t("inventory.fillAll")}
        </button>
        {ownedCount > 0 && (
          <button className="badge" onClick={() => onChange({})}>
            {t("inventory.clear")}
          </button>
        )}
      </div>
      {filtered.length === 0 ? (
        <p className="empty-note">{t("inventory.empty")}</p>
      ) : (
        <div className="ingredient-grid">
          {filtered.map((i) => {
            const qty = inventory[i.id] ?? 0;
            return (
              <div
                key={i.id}
                className={`ing-tile ${qty > 0 ? "owned" : ""}`}
                data-effect={i.effect ?? undefined}
                title={
                  i.locations.length
                    ? `${t("locations")}: ${i.locations.join(", ")}`
                    : name(i)
                }
                onClick={() => set(i.id, qty + 1)}
              >
                {qty > 0 && <span className="qty">×{qty}</span>}
                <ItemIcon icon={i.icon} game={game} alt={name(i)} />
                <div className="name">{name(i)}</div>
                {i.effect && (
                  <div className="eff">{t(`effect.${i.effect}`)}</div>
                )}
                <div className="ctrl" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => set(i.id, qty - 1)}>−</button>
                  <button onClick={() => set(i.id, qty + 1)}>+</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
