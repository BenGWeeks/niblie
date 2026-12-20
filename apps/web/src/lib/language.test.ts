import ts from "typescript";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { feedAlertTitle } from "./manual-feed";
import { expect, test } from "bun:test";
import {
  authError,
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

test("literal translations and native loading states have catalogue entries", () => {
  const entries = new Set<string>();
  for (const base of [
    "../",
    "../../../mobile/src/",
    "../../../mobile/App.tsx",
  ]) {
    const root = new URL(base, import.meta.url);
    const files = base.endsWith(".tsx")
      ? [root]
      : readdirSync(root, { recursive: true, encoding: "utf8" })
          .filter((path) => /\.tsx?$/.test(path) && !path.endsWith(".test.ts"))
          .map((path) => new URL(path.replaceAll("\\", "/"), root));
    for (const file of files) {
      const source = ts.createSourceFile(
        fileURLToPath(file),
        readFileSync(file, "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      function visit(node: ts.Node) {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === "tr"
        ) {
          const key = node.arguments[0];
          if (key && ts.isStringLiteralLike(key)) entries.add(key.text);
        }
        if (
          ts.isJsxSelfClosingElement(node) &&
          node.tagName.getText() === "RequestState"
        ) {
          for (const attr of node.attributes.properties) {
            if (
              ts.isJsxAttribute(attr) &&
              attr.name.getText() === "name" &&
              attr.initializer &&
              ts.isStringLiteral(attr.initializer)
            )
              entries.add(attr.initializer.text);
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
  }
  expect(entries.has("weight history")).toBe(true);
  expect(Array.from(entries).filter((key) => !Object.hasOwn(fr, key))).toEqual(
    [],
  );
});

test("sign-in failures and feed alerts follow the chosen language and keep names intact", () => {
  for (const language of ["fr", "es", "hu"] as const) {
    const tr = translator(language);
    expect(
      authError(
        { code: "INVALID_CODE", message: "Invalid code" },
        "fallback",
        tr,
      ),
    ).toBe(tr("Check the code and try again."));
    expect(
      authError({ code: "INVALID_EMAIL_OR_PASSWORD" }, "fallback", tr),
    ).toBe(tr("Invalid email or password"));
    expect(authError({ status: 429 }, "fallback", tr)).toBe(
      tr("Too many attempts. Please try again later."),
    );
    expect(authError({ message: "provider error" }, "fallback", tr)).toBe(
      "fallback",
    );
    expect(feedAlertTitle({ name: "Home", time: "09:00" }, undefined, tr)).toBe(
      "Home · 09:00 " + tr("feed reported failed"),
    );
    const check = {
      id: "one",
      name: "Home",
      deviceId: "unit",
      requestedAt: "now",
      summary: "Empty hopper test · 1 cycle reported late",
    };
    expect(feedAlertTitle(check, undefined, tr)).toBe(
      "Home · " + tr(check.summary),
    );
    expect(
      feedAlertTitle(
        { ...check, summary: "Short feed · 2 of 4 portions reported" },
        undefined,
        tr,
      ),
    ).toBe("Home · " + tr("Short feed · {0} of {1} portions reported", 2, 4));
  }
});
