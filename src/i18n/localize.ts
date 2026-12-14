import type { LocalizedText } from "../types";

/** Languages supported by the UI; must stay in sync with i18n resources. */
export type UiLang = keyof LocalizedText;

/**
 * Resolve the best available translation of a localized name/description:
 * requested language -> Spanish -> English (always present).
 */
export function localize(text: LocalizedText, lang: string): string;
export function localize(
  text: LocalizedText | undefined,
  lang: string,
): string | undefined;
export function localize(text: LocalizedText | undefined, lang: string) {
  return text?.[lang as UiLang] ?? text?.es ?? text?.en;
}
