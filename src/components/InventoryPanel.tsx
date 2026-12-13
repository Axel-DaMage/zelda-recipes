import { memo, useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Game, Ingredient, IngredientCategory } from "../types";
import type { Inventory } from "../engine/cook";
import { ItemIcon } from "./Icon";

const IngTile = memo(function IngTile({
  ing,
  qty,
  game,
  label,
  effectLabel,
  title,
  onSet,
}: {
  ing: Ingredient;
  qty: number;
  game: Game;
  label: string;
  effectLabel: string | null;
  title: string;
  onSet: (id: string, qty: number) => void;
}) {
  return (
    <div
      className={`ing-tile ${qty > 0 ? "owned" : ""}`}
      data-effect={ing.effect ?? undefined}
      title={title}
      onClick={() => onSet(ing.id, qty + 1)}
    >
      {qty > 0 && <span className="qty">×{qty}</span>}
      <ItemIcon icon={ing.icon} game={game} alt={label} />
      <div className="name">{label}</div>
      {ing.effect && <div className="eff">{effectLabel}</div>}
      <div className="ctrl" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => onSet(ing.id, qty - 1)}>−</button>
        <button onClick={() => onSet(ing.id, qty + 1)}>+</button>
      </div>
    </div>
  );
});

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

  const invRef = useRef(inventory);
  invRef.current = inventory;
  const set = useCallback(
    (id: string, qty: number) => {
      const next = { ...invRef.current };
      if (qty <= 0) delete next[id];
      else next[id] = Math.min(qty, 999);
      onChange(next);
    },
    [onChange],
  );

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
          {filtered.map((i) => (
            <IngTile
              key={i.id}
              ing={i}
              qty={inventory[i.id] ?? 0}
              game={game}
              label={name(i)}
              effectLabel={i.effect ? t(`effect.${i.effect}`) : null}
              title={
                i.locations.length
                  ? `${t("locations")}: ${i.locations.join(", ")}`
                  : name(i)
              }
              onSet={set}
            />
          ))}
        </div>
      )}
    </section>
  );
}
