import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { androidDownload, defaultAndroidTag } from "../src/lib/install-links";

const repo = "https://github.com/BenGWeeks/niblie";
const pages = { en: "index", fr: "fr", es: "es", hu: "hu" };
const tour = { activity: "day", training: "training", health: "health" };

test("gateway setup tracks the release linked by the website", () => {
  const guide = readFileSync(
    resolve(__dirname, "../../../docs/gateway.md"),
    "utf8",
  );
  expect(guide).toContain(`/releases/tag/${defaultAndroidTag})`);
  expect(guide).toContain(`git clone --branch ${defaultAndroidTag} `);
});

for (const [lang, pageName] of Object.entries(pages)) {
  test(`the public site works offline in ${lang}`, async ({ page }) => {
    const requests: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.route(/^https?:/, (route) => {
      requests.push(new URL(route.request().url()).origin);
      return route.abort();
    });
    const file = pathToFileURL(
      resolve(__dirname, "../../../site", pageName + ".html"),
    );
    await page.goto(file.href + "#tour");
    await expect(page.locator("#connections .intake-beta")).toHaveText(
      lang === "fr" ? "Bêta" : lang === "hu" ? "Béta" : "Beta",
    );
    await expect(page.locator("#gateway li")).toHaveCount(3);
    await expect(page.locator("#gateway")).toContainText("Frigate");
    await expect(page.locator("#gateway")).toContainText("Home Assistant");
    const menu = page.locator(".language");
    await expect(page.locator("html")).toHaveAttribute(
      "lang",
      new RegExp("^" + lang + "(-|$)"),
    );
    await expect(menu.locator("a[aria-current=page]")).toHaveAttribute(
      "lang",
      lang,
    );
    const download = page.locator(".downloads a[href$='.apk']");
    await expect(download).toHaveAttribute("href", androidDownload);
    const label = defaultAndroidTag.slice(1).replace("-rc.", " RC");
    const badge = await download.locator("small").innerText();
    expect(badge.split("·").pop()?.trim()).toBe(label);
    await expect(
      page.locator(".downloads a[href^='https://testflight.apple.com/']"),
    ).toHaveCount(1);
    await expect(page.locator(".verify-download")).toHaveAttribute(
      "href",
      `${repo}/releases/tag/${defaultAndroidTag}`,
    );
    for (const path of [
      "blob/main/docs/gateway.md",
      `blob/${defaultAndroidTag}/docs/bridge.md`,
      `tree/${defaultAndroidTag}#start-locally`,
      `blob/${defaultAndroidTag}/docs/recognition.md`,
      `blob/${defaultAndroidTag}/docs/home-assistant.md`,
      `blob/${defaultAndroidTag}/docs/local-feeding.md`,
      `blob/${defaultAndroidTag}/LICENSE`,
    ]) {
      await expect(page.locator(`a[href="${repo}/${path}"]`)).toHaveCount(1);
    }
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [panel, picture] of Object.entries(tour)) {
        await page.locator(`.views button[aria-controls=${panel}]`).click();
        const shot = page.locator(`#${panel} .screenshot`);
        await shot.click();
        const enlarged = page.locator("dialog img");
        await expect(enlarged).toBeVisible();
        const suffix =
          (width === 320 ? "-phone" : "") + (lang === "en" ? "" : "-" + lang);
        const src = new URL("images/" + picture + suffix + ".webp", file).href;
        await expect(enlarged).toHaveAttribute("src", src);
        await enlarged.evaluate((image: HTMLImageElement) => image.decode());
        await page.keyboard.press("Escape");
        await expect(enlarged).toBeHidden();
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    await menu.locator("summary").click();
    for (const [code, name] of Object.entries(pages)) {
      await expect(menu.locator(`a[lang=${code}]`)).toHaveAttribute(
        "href",
        name + ".html",
      );
    }
    const next = lang === "en" ? "hu" : "en";
    await menu.locator(`a[lang=${next}]`).click();
    await expect(page).toHaveURL(
      new URL(pages[next] + ".html#tour", file).href,
    );
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}
