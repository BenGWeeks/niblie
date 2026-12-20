import { expect, test } from "@playwright/test";

test("camera and pet cards use available space across tablet breakpoints", async ({
  page,
}) => {
  for (const view of ["devices", "pets"]) {
    await page.goto("/demo/" + view);
    const grid = page.locator("." + view + "-grid");
    const link = page.locator('.sidebar nav [aria-current="page"]');
    await expect(link).toHaveAccessibleName(
      view === "devices" ? "Devices" : "Pets",
    );
    for (const width of [
      320, 390, 560, 561, 849, 850, 851, 852, 1100, 1101, 1366, 1820,
    ]) {
      await page.setViewportSize({ width, height: 830 });
      const fit = await grid.evaluate((el) => ({
        room: el.clientWidth,
        card: el.children[0].getBoundingClientRect().width,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }));
      expect(fit.overflow, view + " at " + width).toBe(0);
      if (width > 850) {
        const offset = await link.evaluate((a) => {
          const centre = (selector: string) => {
            const rect = a.querySelector(selector)!.getBoundingClientRect();
            return rect.y + rect.height / 2;
          };
          return Math.abs(centre("svg") - centre(".nav-label"));
        });
        expect(offset).toBeLessThan(1);
      }
      expect(fit.card, view + " card at " + width).toBeGreaterThanOrEqual(
        Math.min(279, fit.room - 1),
      );
      if (width >= 849 && width <= 852)
        expect(fit.card).toBeLessThan(fit.room / 2);
    }
    const trigger = page.getByRole("button", {
      name: view === "devices" ? "Add a device" : "Add an animal",
      exact: true,
    });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator('input[name="name"]')).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByLabel("Close form")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.locator(":focus")).toHaveCount(1);
    for (let n = 0; n < 12; n++) {
      await page.keyboard.press("Tab");
      await expect(dialog.locator(":focus")).toHaveCount(1);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
});

test("the sample day can be restored and the date controls stay together", async ({
  page,
}) => {
  await page.goto("/demo");
  const calendar = page.locator(".day-navigation");
  const date = calendar.getByLabel("Choose day");
  const original = await date.inputValue();
  await calendar.getByRole("button", { name: "Previous day" }).click();
  await expect(date).not.toHaveValue(original);
  for (const width of [320, 390, 560, 561, 700, 851, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    const position = await calendar
      .locator(".day-controls > *")
      .evaluateAll((els) =>
        els.map((el) => Math.round(el.getBoundingClientRect().y)),
      );
    expect(new Set(position).size, "calendar at " + width).toBe(1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBe(0);
  }
  await page.getByRole("button", { name: "Return to sample day" }).click();
  await expect(date).toHaveValue(original);
  await expect(
    page.locator(".today-kpis article").first().locator("strong"),
  ).toHaveText("2");
  await page.goto("/demo/recordings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Recordings",
  );
  await expect(page.locator(".topbar")).toContainText("Recordings");
});

for (const [width, height] of [
  [1280, 720],
  [1920, 1080],
]) {
  test(
    "TV starts on a camera and Escape dismisses before leaving at " +
      height +
      "p",
    async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/demo/tv");
      const tile = page.getByRole("button", {
        name: "Watch The breakfast nook",
      });
      await expect(tile).toBeFocused();
      await expect(tile).toBeInViewport({ ratio: 0.99 });
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toBeInViewport({ ratio: 0.95 });
      await page.keyboard.press("Escape");
      await expect(page.getByRole("status")).toHaveCount(0);
      await expect(tile).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(page.locator(".tv-view nav a:focus")).toHaveCount(1);
      await page.keyboard.press("ArrowUp");
      await expect(tile).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(/\/demo\/devices$/);
    },
  );
}

test("TV sign-in returns to the protected TV view", async ({ page }) => {
  await page.goto("/app/tv?next=https://example.org");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Ftv$/);
  await expect(page.locator(".tv-view")).toHaveCount(0);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
});
