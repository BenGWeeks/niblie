import { expect, test } from "bun:test";
import {
  languageInfo,
  languages,
  roleLabel,
  speciesLabel,
  translator,
} from "./language";
import fr from "./locales/fr.json";
import es from "./locales/es.json";
import hu from "./locales/hu.json";

test("each locale has the same complete set of nonempty phrases and slots", () => {
  const keys = Object.keys(fr).sort();
  const slots = (value: string) =>
    Array.from(value.matchAll(/\{(\d+)\}/g), (m) => m[1]).sort();
  for (const dictionary of [fr, es, hu]) {
    expect(Object.keys(dictionary).sort()).toEqual(keys);
    for (const [key, value] of Object.entries(dictionary)) {
      expect(value.trim().length, key).toBeGreaterThan(0);
      expect(slots(value), key).toEqual(slots(key));
    }
  }
});
test("language is local to a translator and defaults safely to English", () => {
  for (const language of languages)
    expect(languageInfo(language.code)).toBe(language);
  for (const bad of ["en-US", "ES", null, "", "toString", "__proto__"])
    expect(languageInfo(bad).code).toBe("en");
  const french = translator("fr"),
    spanish = translator("es"),
    english = translator("en");
  expect(french("Home")).toBe("Accueil");
  expect(spanish("Home")).toBe("Inicio");
  expect(english("Home")).toBe("Home");
  expect(french("Home")).toBe("Accueil");
  expect(french("__proto__")).toBe("__proto__");
  expect(french("Unmapped")).toBe("Unmapped");
});
test("names, markup-like text, and values resembling tokens are data", () => {
  const tr = translator("hu");
  expect(tr("{0}’s daily activity", "Home")).toBe("Home napi aktivitása");
  expect(tr("{0}’s daily activity", "$&{1}<b>")).toBe(
    "$&{1}<b> napi aktivitása",
  );
  expect(speciesLabel("goat", tr)).toBe("Kecske");
  expect(speciesLabel("Home", tr)).toBe("Home");
  expect(roleLabel("owner", tr)).toBe("Tulajdonos");
  expect(roleLabel("member", tr)).toBe("Megtekintő");
});
