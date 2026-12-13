import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Game } from "./types";
import { gameData } from "./data";
import type { Inventory } from "./engine/cook";
import { InventoryPanel } from "./components/InventoryPanel";
import { ResultsPanel } from "./components/ResultsPanel";

const loadInv = (game: Game): Inventory => {
  try {
    return JSON.parse(localStorage.getItem(`inv-${game}`) ?? "{}");
  } catch {
    return {};
  }
};

const LANGS = [
  ["en", "🇬🇧", "English"],
  ["es", "🇪🇸", "Español"],
] as const;

export default function App() {
  const { t, i18n } = useTranslation();
  const [game, setGame] = useState<Game>(
    (localStorage.getItem("game") as Game) ?? "totk",
  );
  const [langOpen, setLangOpen] = useState(false);
  const [inventories, setInventories] = useState<Record<Game, Inventory>>({
    botw: loadInv("botw"),
    totk: loadInv("totk"),
  });

  useEffect(() => {
    localStorage.setItem("game", game);
    localStorage.setItem(`inv-${game}`, JSON.stringify(inventories[game]));
  }, [game, inventories]);

  const setInventory = (inv: Inventory) =>
    setInventories((prev) => ({ ...prev, [game]: inv }));

  const setLang = (lng: string) => {
    i18n.changeLanguage(lng);
    localStorage.setItem("lang", lng);
  };

  const data = gameData[game];

  return (
    <div className="app" data-game={game}>
      <header className="top">
        <h1>{t("app.title")}</h1>
        <span className="subtitle">{t("app.subtitle")}</span>
        <div className="game-switch">
          {(["botw", "totk"] as Game[]).map((g) => (
            <button
              key={g}
              className={game === g ? "active" : ""}
              onClick={() => setGame(g)}
              title={t(`game.${g}`)}
            >
              <img
                src={`${import.meta.env.BASE_URL}branding/${g}-logo.webp`}
                alt={t(`game.${g}`)}
              />
            </button>
          ))}
        </div>
        <div className="lang-dropdown">
          <button
            className="lang"
            onClick={() => setLangOpen((v) => !v)}
            title={t("lang")}
            aria-label={t("lang")}
          >
            {LANGS.find(([l]) => l === i18n.language)?.[1] ?? "🌐"}
          </button>
          {langOpen && (
            <div className="lang-menu">
              {LANGS.map(([lng, flag, name]) => (
                <button
                  key={lng}
                  className={i18n.language === lng ? "active" : ""}
                  onClick={() => {
                    setLang(lng);
                    setLangOpen(false);
                  }}
                >
                  {flag} {name}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <main className="layout">
        <InventoryPanel
          game={game}
          ingredients={data.ingredients}
          inventory={inventories[game]}
          onChange={setInventory}
        />
        <ResultsPanel
          game={game}
          data={data}
          inventory={inventories[game]}
          onQuickAdd={(picks) => {
            const next = { ...inventories[game] }
            for (const [id, q] of Object.entries(picks))
              next[id] = (next[id] ?? 0) + q
            setInventory(next)
          }}
        />
      </main>

      <footer className="foot">{t("app.disclaimer")}</footer>
    </div>
  );
}
