import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Game, GameData } from "./types";
import type { Inventory } from "./engine/cook";
import {
  buildShareHash,
  decodeInventory,
  encodeInventory,
  parseShareHash,
} from "./engine/share";
import { InventoryPanel } from "./components/InventoryPanel";
import { ResultsPanel } from "./components/ResultsPanel";
import { LegalModal } from "./components/LegalModal";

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
  ["fr", "🇫🇷", "Français"],
  ["de", "🇩🇪", "Deutsch"],
  ["ja", "🇯🇵", "日本語"],
  ["pt", "🇵🇹", "Português"],
  ["it", "🇮🇹", "Italiano"],
] as const;

// Game datasets are large JSON payloads; split them out of the main chunk and
// fetch only the active game, caching the result for instant switching back.
const dataCache = new Map<Game, Promise<GameData>>();
const loadGameData = (game: Game): Promise<GameData> => {
  let pending = dataCache.get(game);
  if (!pending) {
    pending = Promise.all([
      import(`./data/${game}/ingredients.json`),
      import(`./data/${game}/recipes.json`),
    ]).then(([ingredients, recipes]) => ({
      ingredients: ingredients.default as GameData["ingredients"],
      recipes: recipes.default as GameData["recipes"],
    }));
    dataCache.set(game, pending);
  }
  return pending;
};

export default function App() {
  const { t, i18n } = useTranslation();
  const [game, setGame] = useState<Game>(
    (localStorage.getItem("game") as Game) ?? "totk",
  );
  const [langOpen, setLangOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [inventories, setInventories] = useState<Record<Game, Inventory>>({
    botw: loadInv("botw"),
    totk: loadInv("totk"),
  });

  // Ordered ingredient ids per game, filled as datasets load: index-based
  // encoding needs them both for writing and reading share links.
  const orderRef = useRef<Partial<Record<Game, string[]>>>({});
  // `#inv=` segments from the URL the app was opened with, kept verbatim so
  // the hash survives until the matching dataset is decoded and applied.
  const pendingSegRef = useRef<Partial<Record<Game, string>>>(
    parseShareHash(window.location.hash),
  );

  // Shared link wins over localStorage: decode each `#inv=` segment once its
  // game's dataset is available and replace that game's inventory.
  useEffect(() => {
    let live = true;
    for (const g of ["botw", "totk"] as Game[]) {
      const enc = pendingSegRef.current[g];
      if (!enc) continue;
      void loadGameData(g)
        .then((d) => {
          const order = d.ingredients.map((i) => i.id);
          orderRef.current[g] = order;
          const inv = decodeInventory(enc, order);
          if (live && Object.keys(inv).length)
            setInventories((prev) => ({ ...prev, [g]: inv }));
          delete pendingSegRef.current[g];
        })
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    localStorage.setItem("game", game);
    localStorage.setItem(`inv-${game}`, JSON.stringify(inventories[game]));
  }, [game, inventories]);

  // Keep the document language in sync with the active UI language so
  // screen readers announce content with the right pronunciation rules.
  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);

  // Language menu: close on Escape (returning focus to the trigger) and on
  // any pointer interaction outside the dropdown.
  const langRef = useRef<HTMLDivElement>(null);
  const langBtnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!langOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLangOpen(false);
        langBtnRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!langRef.current?.contains(e.target as Node)) setLangOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [langOpen]);

  const setInventory = useCallback(
    (inv: Inventory) => setInventories((prev) => ({ ...prev, [game]: inv })),
    [game],
  );

  const setLang = (lng: string) => {
    i18n.changeLanguage(lng);
    localStorage.setItem("lang", lng);
  };

  useEffect(() => {
    if (!langOpen) return;
    const menu = langRef.current?.querySelector<HTMLElement>(".lang-menu");
    const current =
      menu?.querySelector<HTMLElement>('[aria-checked="true"]') ??
      menu?.querySelector<HTMLElement>('[role="menuitemradio"]');
    current?.focus();
  }, [langOpen]);

  const [loaded, setLoaded] = useState<{
    game: Game;
    data: GameData;
  } | null>(null);
  useEffect(() => {
    let live = true;
    loadGameData(game)
      .then((d) => {
        if (live) setLoaded({ game, data: d });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [game]);
  // Never render stale data from the other game: icons are namespaced per
  // game, so a mismatch would flash broken images while the chunk loads.
  const data = loaded?.game === game ? loaded.data : null;

  // Keep the URL hash in sync with the inventories so the address bar is
  // always a valid share link. replaceState avoids history spam; a fully
  // empty inventory removes the hash entirely.
  useEffect(() => {
    if (data) orderRef.current[game] = data.ingredients.map((i) => i.id);
    const segments: Partial<Record<Game, string>> = {};
    for (const g of ["botw", "totk"] as Game[]) {
      const order = orderRef.current[g];
      if (order) {
        const enc = encodeInventory(inventories[g], order);
        if (enc) segments[g] = enc;
      } else if (pendingSegRef.current[g]) {
        // dataset not loaded yet — keep the incoming segment untouched
        segments[g] = pendingSegRef.current[g];
      } else if (Object.keys(inventories[g] ?? {}).length) {
        // inventory exists but the dataset order was never loaded (user
        // never switched to this game): fetch it so the hash becomes a
        // complete share link instead of silently dropping this game
        void loadGameData(g)
          .then((d) => {
            orderRef.current[g] = d.ingredients.map((i) => i.id);
            setInventories((prev) => ({ ...prev }));
          })
          .catch(() => {});
      }
    }
    const hash = buildShareHash(segments);
    const base = window.location.pathname + window.location.search;
    window.history.replaceState(null, "", hash ? `${base}${hash}` : base);
  }, [data, game, inventories]);

  const copyShareLink = async () => {
    // Make sure both datasets are loaded so the link carries both games.
    for (const g of ["botw", "totk"] as Game[]) {
      if (orderRef.current[g]) continue;
      try {
        const d = await loadGameData(g);
        orderRef.current[g] = d.ingredients.map((i) => i.id);
      } catch {
        // leave that game's segment out of the link
      }
    }
    const segments: Partial<Record<Game, string>> = {};
    for (const g of ["botw", "totk"] as Game[]) {
      const order = orderRef.current[g];
      if (!order) continue;
      const enc = encodeInventory(inventories[g], order);
      if (enc) segments[g] = enc;
    }
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}${buildShareHash(segments)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // clipboard API unavailable (insecure context, denied permission):
      // fall back to the legacy selection-based copy
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        // nothing else we can do
      }
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="app" data-game={game}>
      <header className="top">
        <img
          className="app-logo"
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt={t("app.title")}
        />
        <span className="subtitle">{t("app.subtitle")}</span>
        <div className="game-switch">
          {(["botw", "totk"] as Game[]).map((g) => (
            <button
              key={g}
              className={game === g ? "active" : ""}
              onClick={() => setGame(g)}
              title={t(`game.${g}`)}
              aria-pressed={game === g}
            >
              <img
                src={`${import.meta.env.BASE_URL}branding/${g}-logo.webp`}
                alt={t(`game.${g}`)}
              />
            </button>
          ))}
        </div>
        <div className="lang-dropdown" ref={langRef}>
          <button
            className="lang"
            ref={langBtnRef}
            onClick={() => setLangOpen((v) => !v)}
            title={t("lang")}
            aria-label={t("lang")}
            aria-haspopup="menu"
            aria-expanded={langOpen}
          >
            {LANGS.find(([l]) => l === i18n.language)?.[1] ?? "🌐"}
          </button>
          {langOpen && (
            <div
              className="lang-menu"
              role="menu"
              aria-label={t("lang")}
              onKeyDown={(e) => {
                const items = Array.from(
                  e.currentTarget.querySelectorAll<HTMLElement>(
                    '[role="menuitemradio"]',
                  ),
                );
                const idx = items.indexOf(
                  document.activeElement as HTMLElement,
                );
                let next = -1;
                if (e.key === "ArrowDown") next = (idx + 1) % items.length;
                else if (e.key === "ArrowUp")
                  next = (idx - 1 + items.length) % items.length;
                else if (e.key === "Home") next = 0;
                else if (e.key === "End") next = items.length - 1;
                if (next >= 0) {
                  e.preventDefault();
                  items[next]?.focus();
                }
              }}
            >
              {LANGS.map(([lng, flag, name]) => (
                <button
                  key={lng}
                  role="menuitemradio"
                  aria-checked={i18n.language === lng}
                  className={i18n.language === lng ? "active" : ""}
                  onClick={() => {
                    setLang(lng);
                    setLangOpen(false);
                    langBtnRef.current?.focus();
                  }}
                >
                  {flag} {name}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          className={`game-switch-btn${copied ? " copied" : ""}`}
          onClick={copyShareLink}
          aria-label={t(copied ? "copied" : "share")}
          title={t(copied ? "copied" : "share")}
        >
          {copied ? (
            <svg
              width="24"
              height="24"
              viewBox="0 0 16 16"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M13.854 3.646a.5.5 0 0 1 0 .708l-7 7a.5.5 0 0 1-.708 0l-3.5-3.5a.5.5 0 1 1 .708-.708L6.5 10.293l6.646-6.647a.5.5 0 0 1 .708 0" />
            </svg>
          ) : (
            <svg
              width="24"
              height="24"
              viewBox="0 0 16 16"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M4.715 6.542 3.343 7.914a3 3 0 1 0 4.243 4.243l1.828-1.829A3 3 0 0 0 8.586 5.5L8 6.086a1 1 0 0 0-.154.199 2 2 0 0 1 .861 3.337L6.88 11.45a2 2 0 1 1-2.83-2.83l.793-.792a4 4 0 0 1-.128-1.287z" />
              <path d="M6.586 4.672A3 3 0 0 0 7.414 9.5l.775-.776a2 2 0 0 1-.896-3.346L9.12 3.55a2 2 0 1 1 2.83 2.83l-.793.792c.112.42.155.855.128 1.287l1.372-1.372a3 3 0 1 0-4.243-4.243z" />
            </svg>
          )}
        </button>
        <a
          className="game-switch-btn"
          href="https://github.com/Axel-DaMage/zelda-recipes"
          target="_blank"
          rel="noreferrer"
          aria-label="GitHub"
          title="GitHub"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
        </a>
      </header>

      <main className="layout">
        {data ? (
          <>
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
                const next = { ...inventories[game] };
                for (const [id, q] of Object.entries(picks))
                  next[id] = (next[id] ?? 0) + q;
                setInventory(next);
              }}
            />
          </>
        ) : (
          <p className="loading-note">{t("app.loading")}</p>
        )}
      </main>

      <footer className="foot">
        <span>{t("footer.creator")}</span>
        <button className="linklike" onClick={() => setLegalOpen(true)}>
          {t("footer.legal")}
        </button>
      </footer>
      <LegalModal open={legalOpen} onClose={() => setLegalOpen(false)} />
    </div>
  );
}
