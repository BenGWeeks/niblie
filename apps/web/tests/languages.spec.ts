import { test, expect } from "@playwright/test";
import { languageKey, languages, translator } from "../src/lib/language";
import { androidRelease } from "../src/lib/install-links";
const androidDownload = androidRelease(process.env.NIBLIE_ANDROID_RELEASE);
for (const { code, name } of languages) {
  test(`${name} works on a narrow phone, including sign-in and household navigation`, async ({
    browser,
    baseURL,
  }) => {
    const page = await browser.newPage({
      baseURL,
      userAgent: "Mozilla/5.0 (Linux; Android 16; Mobile)",
      hasTouch: true,
      viewport: { width: 320, height: 740 },
    });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const tr = translator(code);
    const fits = async () =>
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
    try {
      await page.goto("/login");
      await expect(
        page.getByRole("link", { name: "Download Android APK" }),
      ).toBeVisible();
      const email = page.locator("input[name=email]");
      await email.fill("visitor@example.test");
      const picker = page.getByRole("combobox");
      await expect(picker.locator("option")).toHaveText(
        languages.map((l) => l.name),
      );
      await picker.selectOption(code);
      await expect(page.locator("html")).toHaveAttribute("lang", code);
      await expect(email).toHaveValue("visitor@example.test");
      await expect(
        page.getByRole("link", { name: tr("Download Android APK") }),
      ).toHaveAttribute("href", androidDownload);
      const copy = page.getByRole("button", {
        name: tr("Copy server address"),
      });
      await expect(copy).toBeVisible();
      // Spoken commands must match the full visible label in each language.
      await expect(copy).toHaveAccessibleName(
        (await copy.innerText()).replace(/\s+/g, " ").trim(),
      );
      await expect(
        page.getByRole("button", { name: tr("Sign in") }),
      ).toBeInViewport();
      await expect(
        page.getByRole("link", { name: tr("Download Android APK") }),
      ).toBeInViewport({ ratio: 1 });
      await fits();
      await page.reload();
      await expect(
        page.getByRole("heading", { name: tr("Welcome home.") }),
      ).toBeVisible();
      await expect(
        page.getByRole("combobox", { name: tr("Language") }),
      ).toHaveValue(code);
      await page.goto("/invite/fabricated");
      await expect(
        page.getByRole("heading", {
          name: tr("This invitation is no longer active."),
        }),
      ).toBeVisible();
      await fits();
      await page.goto("/demo");
      await expect(
        page.getByRole("link", { name: tr("Pets"), exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: tr("Activity timeline") }),
      ).toBeVisible();
      await fits();
      await page.goto("/demo/settings");
      const settings = page.getByRole("combobox", {
        name: tr("Language on this device"),
        exact: true,
      });
      await expect(settings).toHaveValue(code);
      await fits();
      await settings.selectOption("en");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(
        page.getByRole("link", { name: "Devices", exact: true }),
      ).toBeVisible();
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  });
}
test("server-rendered languages stay separate for different households", async ({
  request,
}) => {
  const [fr, hu, invalid] = await Promise.all(
    ["fr", "hu", "constructor"].map((language) =>
      request.get("/login", {
        headers: { cookie: languageKey + "=" + language },
      }),
    ),
  );
  expect(await fr.text()).toContain('<html lang="fr"');
  expect(await hu.text()).toContain('<html lang="hu"');
  expect(await invalid.text()).toContain('<html lang="en"');
});
