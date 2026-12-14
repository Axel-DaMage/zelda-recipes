export const SUPPORTED_LANGS = [
  "en",
  "es",
  "fr",
  "de",
  "ja",
  "pt",
  "it",
] as const;

/**
 * Picks the best supported language from an ordered list of browser locale
 * tags (e.g. ["es-MX", "en"]). Regional variants fall back to their base
 * language (pt-BR -> pt). Returns "en" when nothing matches.
 */
export function pickLanguage(
  saved: string | null,
  navLanguages: readonly string[],
): string {
  if (saved && (SUPPORTED_LANGS as readonly string[]).includes(saved))
    return saved;
  for (const nav of navLanguages) {
    const base = nav?.toLowerCase().split("-")[0];
    if (base && (SUPPORTED_LANGS as readonly string[]).includes(base))
      return base;
  }
  return "en";
}

/**
 * Initial UI language: an explicit manual choice persisted in localStorage
 * always wins; otherwise derive from the browser/system locale — no IP
 * lookup, no cookies, no network, no consent needed. Defaults to English.
 */
export function detectLanguage(): string {
  const navs =
    typeof navigator !== "undefined" && navigator.languages?.length
      ? navigator.languages
      : typeof navigator !== "undefined" && navigator.language
        ? [navigator.language]
        : [];
  return pickLanguage(localStorage.getItem("lang"), navs);
}
