import { expect, test } from "@playwright/test";
import {
  androidRelease,
  testFlightApp,
  testFlightJoin,
} from "../src/lib/install-links";

const invite = testFlightJoin(process.env.TESTFLIGHT_JOIN_URL);
const androidDownload = androidRelease(process.env.NIBLIE_ANDROID_RELEASE);
for (const [platform, agent, href] of [
  ["Android", "Linux; Android 16; Mobile", androidDownload],
  [
    "iPhone",
    "iPhone; CPU iPhone OS 18_5 like Mac OS X",
    invite ?? testFlightApp,
  ],
] as const) {
  test(`login offers the correct Niblie app on ${platform}`, async ({
    browser,
    baseURL,
  }) => {
    const page = await browser.newPage({
      baseURL,
      userAgent: `Mozilla/5.0 (${agent}) AppleWebKit/605.1.15 Mobile`,
      hasTouch: true,
      viewport: { width: 320, height: 740 },
    });
    try {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            writeText: async (value: string) => {
              document.documentElement.dataset.copied = value;
            },
          },
        });
      });
      await page.goto("/login?next=/invite/never-share-me");
      const options = page.getByRole("region", { name: "Niblie phone app" });
      await expect(options.getByRole("link")).toHaveCount(2);
      await expect(
        options.getByRole("link", { name: "Open Niblie" }),
      ).toHaveAttribute("href", "niblie:///");
      const download = options.getByRole("link", {
        name: platform === "Android" ? /Android APK/ : /TestFlight/,
      });
      await expect(download).toHaveAttribute("href", href);
      await expect(download).toBeInViewport({ ratio: 1 });
      await expect(download).toHaveAttribute("referrerpolicy", "no-referrer");
      await expect(download).toHaveAttribute("rel", /noreferrer/);
      const copy = options.getByRole("button", { name: /Copy server address/ });
      await copy.click();
      await expect(options.getByRole("status")).toHaveText("Address copied");
      const server = await copy.locator("strong").innerText();
      expect(new URL(server).origin).toBe(server);
      expect(server).not.toContain("never-share-me");
      await expect(page.locator("html")).toHaveAttribute("data-copied", server);
      if (platform === "iPhone" && !invite)
        await expect(
          options.getByText(/separate TestFlight invitation/),
        ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Sign in" }),
      ).toBeInViewport();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
    } finally {
      await page.close();
    }
  });
}
test("desktop login keeps the app downloads out of the form", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Niblie phone app" }),
  ).toHaveCount(0);
});
