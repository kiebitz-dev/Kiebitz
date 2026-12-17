/**
 * Die Wörterbücher selbst · ohne React und ohne App-Anbindung.
 *
 * Getrennt von `lib/i18n.tsx`, weil dort der Provider steht und der die
 * Einstellungen liest — also die Tauri-Brücke. Wer nur ein Wörterbuch braucht
 * (das Test-Setup, ein Skript), zöge sie sonst mit herein: Ein Testfile, das
 * `@tauri-apps/api/core` ersetzt, käme zu spät, weil `settings.ts` die echte
 * `invoke` schon in der Hand hätte.
 *
 * Hier hängt deshalb nichts als die Wörterbücher.
 */
import type { Key } from "./de";
import { en } from "./en";

/**
 * Reihenfolge der Sprachwahl · Englisch und Deutsch zuerst (die beiden von
 * Hand gepflegten Wörterbücher), danach nach Sprecherzahl.
 */
export const LOCALES = ["en", "de", "es", "fr", "hi", "ar", "zh"] as const;

export type Locale = (typeof LOCALES)[number];

/**
 * BCP-47-Tag für `Intl` (Zahlen, Datum, Uhrzeit).
 *
 * Arabisch bekommt bewusst `-u-nu-latn`: die Achsenbeschriftungen der Charts
 * kommen von Recharts als rohe Zahlen, und ein Tooltip in ٠١٢ neben einer
 * Achse in 012 liest sich wie ein Fehler.
 */
export const LOCALE_TAGS: Record<Locale, string> = {
  en: "en-US",
  de: "de-DE",
  es: "es-ES",
  fr: "fr-FR",
  hi: "hi-IN",
  ar: "ar-u-nu-latn",
  zh: "zh-CN",
};

export type Dictionary = Record<Key, string>;

/** Prüft einen gespeicherten Wert (Settings, localStorage) gegen die Liste. */
export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/**
 * Fest im Startbündel liegt genau ein Wörterbuch: Englisch. Es ist die
 * Voreinstellung einer frischen Installation und zugleich die Rückfallebene
 * für jeden Schlüssel — mehr braucht der erste Bildaufbau nicht.
 *
 * Deutsch kommt nach wie die fünf anderen Sprachen. Es ist die Quelle, in der
 * die Texte gepflegt werden, aber im gebauten Bündel ist es einfach das
 * zweitgrößte Wörterbuch: rund hundert Kilobyte, die englische, spanische oder
 * chinesische Nutzer nie zu Gesicht bekommen. Wer auf Deutsch startet, sieht
 * dafür einen Bildaufbau lang Englisch — dieselbe Kröte, die die anderen fünf
 * Sprachen seit jeher schlucken, und aus einer Datei nachgeladen, die neben
 * der App liegt.
 */
const dicts: Partial<Record<Locale, Dictionary>> = { en };

const localeLoaders: Partial<Record<Locale, () => Promise<Dictionary>>> = {
  de: () => import("./de").then((module) => module.de),
  es: () => import("./es").then((module) => module.es),
  fr: () => import("./fr").then((module) => module.fr),
  hi: () => import("./hi").then((module) => module.hi),
  ar: () => import("./ar").then((module) => module.ar),
  zh: () => import("./zh").then((module) => module.zh),
};

const localeRequests = new Map<Locale, Promise<Dictionary>>();

/** Ist das Wörterbuch schon zur Hand? Dann startet der Provider damit. */
export function localeReady(locale: Locale): boolean {
  return dicts[locale] != null;
}

/** Loads and memoizes an optional language pack. */
export function loadLocale(locale: Locale): Promise<Dictionary> {
  const loaded = dicts[locale];
  if (loaded) return Promise.resolve(loaded);
  let request = localeRequests.get(locale);
  if (!request) {
    const loader = localeLoaders[locale];
    if (!loader) return Promise.resolve(en);
    request = loader().then((dictionary) => {
      dicts[locale] = dictionary;
      return dictionary;
    });
    localeRequests.set(locale, request);
    void request.catch(() => localeRequests.delete(locale));
  }
  return request;
}

export type TFunc = (key: Key, params?: Record<string, string | number>) => string;

/**
 * Ein Parameter, wie er im Satz steht.
 *
 * Zahlen bekommen das Dezimalzeichen der Sprache · `String(5.5)` schriebe
 * „5.5 Punkte" mitten in einen deutschen Satz. Gruppiert wird nicht: ganze
 * Zahlen kommen, wo sie Tausender haben können, schon als `deInt` herein, und
 * eine Jahreszahl oder Elo soll nicht „2.026" heißen.
 */
function paramText(locale: Locale, value: string | number): string {
  if (typeof value !== "number" || Number.isInteger(value) || !Number.isFinite(value)) {
    return String(value);
  }
  return value.toLocaleString(LOCALE_TAGS[locale], {
    useGrouping: false,
    maximumFractionDigits: 2,
  });
}

const pluralRules = new Map<Locale, Intl.PluralRules>();

/**
 * Zahlwert eines Parameters für die Mehrzahl. Gezählte Dinge kommen oft schon
 * formatiert („1", „1.204") · nur was eindeutig als Zahl lesbar ist, zählt.
 */
function countOf(value: string | number | undefined): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value);
  return null;
}

/**
 * Mehrzahl im Text: `{n|Partie|Partien}` wählt nach dem Wert von `n` die Form
 * der Sprache (`Intl.PluralRules`) · „1 Partie", „2 Partien", auf Französisch
 * auch „0 partie". Unbekannter Wert → die zweite Form.
 */
function applyPlurals(
  locale: Locale,
  text: string,
  params: Record<string, string | number>
): string {
  return text.replace(/\{([a-zA-Z]+)\|([^|{}]*)\|([^|{}]*)\}/g, (_, name, one, other) => {
    const count = countOf(params[name]);
    if (count == null) return other;
    let rules = pluralRules.get(locale);
    if (!rules) {
      rules = new Intl.PluralRules(LOCALE_TAGS[locale]);
      pluralRules.set(locale, rules);
    }
    return rules.select(count) === "one" ? one : other;
  });
}

export function translate(
  locale: Locale,
  key: Key,
  params?: Record<string, string | number>
): string {
  // Jedes Wörterbuch ist über `Record<Key, string>` vollständig · Englisch
  // trifft deshalb immer, solange das gewählte Paket noch unterwegs ist.
  const lang: Locale = dicts[locale] ? locale : "en";
  let text: string = dicts[lang]?.[key] ?? en[key] ?? key;
  text = applyPlurals(lang, text, params ?? {});
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.split(`{${name}}`).join(paramText(lang, value));
    }
  }
  return text;
}

/** Übersetzer außerhalb von React (z. B. für Benachrichtigungstexte). */
export function translator(locale: Locale): TFunc {
  return (key, params) => translate(locale, key, params);
}
