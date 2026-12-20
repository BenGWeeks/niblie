import fr from "./locales/fr.json";
import es from "./locales/es.json";
import hu from "./locales/hu.json";

export const languages = [
  { code: "en", name: "English", locale: "en-GB" },
  { code: "fr", name: "Français", locale: "fr-FR" },
  { code: "es", name: "Español", locale: "es-ES" },
  { code: "hu", name: "Magyar", locale: "hu-HU" },
] as const;
export type Language = (typeof languages)[number]["code"];
export const languageKey = "niblie-language";
export function languageInfo(value: unknown) {
  return languages.find(({ code }) => code === value) ?? languages[0];
}

const catalogues: Record<Language, Record<string, string>> = {
  en: {},
  fr,
  es,
  hu,
};

// Pass only interface copy to this function. Interpolate names and other
// household data after lookup so they can never be translated as labels.
export function translator(language: Language) {
  const dictionary = catalogues[language];
  return (source: string, ...values: unknown[]): string => {
    const text = Object.hasOwn(dictionary, source)
      ? dictionary[source]
      : source;
    if (!values.length) return text;
    return text.replace(/\{(\d+)\}/g, (token, index) =>
      Number(index) < values.length ? String(values[Number(index)]) : token,
    );
  };
}
// Species may also be free text. Translate the built-in choices only.
const speciesNames = [
  "Cat",
  "Dog",
  "Goat",
  "Bird",
  "Rabbit",
  "Horse",
  "Chicken",
  "Duck",
  "Other",
];
export function speciesLabel(species: string, tr: Translate) {
  const label = speciesNames.find(
    (s) => s.toLowerCase() === species.toLowerCase(),
  );
  return label ? tr(label) : species;
}

export function roleLabel(role: string, tr: Translate) {
  return role
    .split(",")
    .map((key) => {
      const value = key.trim();
      return tr(
        value === "member"
          ? "Viewer"
          : value.charAt(0).toUpperCase() + value.slice(1),
      );
    })
    .join(", ");
}

export type Translate = ReturnType<typeof translator>;
export type LanguageState = {
  language: Language;
  tr: Translate;
  change: (next: Language) => void;
  saved: boolean;
};
