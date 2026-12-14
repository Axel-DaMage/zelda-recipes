import { useTranslation } from "react-i18next";
import type { Game } from "../types";
import { ItemIcon } from "./Icon";
import { Hearts } from "./Hearts";
import { useDialog } from "./useDialog";

export interface RecipeDetail {
  title: string;
  icon?: string;
  hearts?: number;
  hearty?: boolean;
  effect?: string | null;
  effectLevel?: number;
  duration?: number;
  num?: number;
  method?: string;
  note?: string;
  description?: string;
  ingredients: { icon?: string; label: string; qty: number }[];
}

export function RecipeModal({
  game,
  detail,
  onClose,
}: {
  game: Game;
  detail: RecipeDetail | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const dialogRef = useDialog<HTMLDivElement>(detail != null, onClose);

  if (!detail) return null;
  const d = detail;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="recipe-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-modal-title"
        tabIndex={-1}
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="modal-close"
          onClick={onClose}
          aria-label={t("a11y.close")}
        >
          ×
        </button>
        <h3 className="dish-title" id="recipe-modal-title">
          {d.title}
        </h3>
        <div className="dish-hero">
          <ItemIcon icon={d.icon} game={game} alt={d.title} />
        </div>
        {d.description && <p className="dish-desc">{d.description}</p>}
        {(d.effect ||
          (d.duration ?? 0) > 0 ||
          (d.method && d.method !== "pot")) && (
          <div className="dish-stats">
            {d.effect && (
              <span className="badge">
                {t(`effect.${d.effect}`)}
                {d.effectLevel
                  ? ` ${t("results.level", { level: d.effectLevel })}`
                  : ""}
              </span>
            )}
            {d.duration != null && d.duration > 0 && (
              <span className="badge">
                {t("results.duration", {
                  min: Math.floor(d.duration / 60),
                  sec: d.duration % 60,
                })}
              </span>
            )}
            {d.method && d.method !== "pot" && (
              <span className="badge">{d.method}</span>
            )}
          </div>
        )}
        <div className="dish-ings">
          <span className="ings-label">{t("ingredients")}</span>
          <ul>
            {d.ingredients.map((ing, i) => (
              <li
                key={i}
                title={`${ing.label}${ing.qty > 1 ? ` ×${ing.qty}` : ""}`}
              >
                <ItemIcon icon={ing.icon} game={game} alt={ing.label} />
                {ing.qty > 1 && <span className="ing-qty">×{ing.qty}</span>}
              </li>
            ))}
          </ul>
        </div>
        {d.hearts != null && (
          <div className="dish-hearts">
            <Hearts value={d.hearts} hearty={d.hearty} />
          </div>
        )}
        {d.note && <p className="dish-note">{d.note}</p>}
      </div>
    </div>
  );
}
