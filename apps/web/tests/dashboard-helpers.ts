import { expect, type Page } from "@playwright/test";

export async function checkDashboard(page: Page, origin: string) {
  const device = {
    id: "fountain",
    kind: "fountain",
    name: "Studio fountain",
    enabled: true,
  };
  const devices = Array.from({ length: 4 }, (_, i) => ({
    ...device,
    id: "f" + i,
    name: "Fountain " + (i + 1),
  }));
  const capturedAt = "2026-12-17T23:59:00.000Z";
  const home = {
    id: "sample-household",
    name: "Studio household",
    role: "owner",
  };
  await page.clock.setFixedTime(new Date("2026-12-18T00:01:00.000Z"));
  await page.setViewportSize({ width: 390, height: 812 });
  await page.route("**/api/v1/**", (route) => {
    if (route.request().method() !== "GET") return route.abort();
    const path = new URL(route.request().url()).pathname.replace(
      "/api/v1/",
      "",
    );
    const payload: Record<string, unknown> = {
      household: home,
      households: { households: [home] },
      preferences: {
        preferences: {
          timeZone: "Europe/London",
          dateFormat: "uk",
          clock: "24",
        },
      },
      devices: { devices },
      pets: { pets: [] },
      recordings: { recordings: [] },
      family: { canInvite: true, members: [], invitations: [] },
      "recording-settings": { retentionDays: 30, motionSensitivity: "medium" },
      telemetry: {
        readings: devices.map(({ id }) => ({
          deviceId: id,
          capturedAt,
          todayWaterMl: 215,
          waterPercent: 73,
          todayDrinkCount: 4,
          online: true,
          stale: false,
        })),
      },
      day: {
        recordings: [],
        pets: [],
        devices,
        canEdit: true,
        feedHistoryConnected: false,
      },
      "notifications/feeding": {
        alerts: [
          {
            deviceId: "feeder",
            name: "Studio feeder",
            time: "08:00",
            capturedAt,
            status: "failed",
          },
        ],
      },
    };
    return route.fulfill({ json: payload[path] ?? {} });
  });
  await page.goto(origin + "/app");
  const warnings = page.getByRole("region", { name: "Household alerts" });
  await expect(warnings).toContainText("08:00 feed reported failed");
  await expect(warnings).toContainText("Last checked 17/12/2026, 23:59");
  await page
    .locator(".day-navigation")
    .getByRole("button", { name: "Previous day" })
    .click();
  await expect(warnings).toBeVisible();
  const before = await warnings.boundingBox(),
    after = await page.locator(".day-navigation").boundingBox();
  expect(before!.y + before!.height).toBeLessThan(after!.y);
  await page.goto(origin + "/app/devices");
  const first = page.locator(".fountain-reading").first();
  await expect(first).toContainText("Recorded 17/12/2026, 23:59");
  await expect(first).toContainText("No current reading");
  await expect(first).not.toContainText(/today/i);
  const menu = page.locator('[aria-label="Your account"]');
  const household = page.locator(
    '[aria-label="Switch home: Studio household"]',
  );
  for (const anchor of [menu, household]) {
    await anchor.click();
    await expect(page.locator(".topbar details[open]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(anchor).toBeFocused();
    await expect(page.locator(".topbar details[open]")).toHaveCount(0);
    await anchor.click();
    // The open menu overlaps the title at this width.
    await first.locator(".reading-status").click();
    await expect(page.locator(".topbar details[open]")).toHaveCount(0);
  }
  const firstLink = page.getByRole("link", { name: "Fountain 1", exact: true });
  await firstLink.focus();
  for (const n of [2, 3, 4]) {
    await page.keyboard.press("Tab");
    const link = page.getByRole("link", { name: "Fountain " + n, exact: true });
    await expect(link).toBeFocused();
    await expect
      .poll(async () => {
        const box = await link.boundingBox();
        const bar = await page.locator(".sidebar").boundingBox();
        return box!.y + box!.height + 3 <= bar!.y;
      })
      .toBe(true);
  }
  await page.goto(origin + "/app/settings");
  const shortcuts = page.getByRole("navigation", { name: "Jump to settings" });
  for (const id of ["family", "recording", "account-security"]) {
    await shortcuts.locator('a[href="#' + id + '"]').click();
    await expect(page.locator("#" + id)).toBeInViewport();
    await expect(page.locator("#" + id)).toBeFocused();
  }
  await expect(
    page.getByRole("button", { name: /^Add (a )?device$/ }),
  ).toHaveCount(1);
}
