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

export default function App() {
  const { t, i18n } = useTranslation();
  const [game, setGame] = useState<Game>(
    (localStorage.getItem("game") as Game) ?? "totk",
  );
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
        <div className="tabs">
          {(["botw", "totk"] as Game[]).map((g) => (
            <button
              key={g}
              className={game === g ? "active" : ""}
              onClick={() => setGame(g)}
            >
              {t(`game.${g}`)}
            </button>
          ))}
        </div>
        <select
          value={i18n.language}
          onChange={(e) => setLang(e.target.value)}
          aria-label={t("lang")}
        >
          <option value="en">English</option>
          <option value="es">Español</option>
        </select>
      </header>

      <main className="layout">
        <InventoryPanel
          game={game}
          ingredients={data.ingredients}
          inventory={inventories[game]}
          onChange={setInventory}
        />
        <ResultsPanel game={game} data={data} inventory={inventories[game]} />
      </main>

      <footer className="foot">{t("app.disclaimer")}</footer>
    </div>
  );
}
