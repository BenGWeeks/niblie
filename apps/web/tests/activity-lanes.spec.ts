import { expect, test } from "@playwright/test";

test("grouping a day by device preserves the selected pet moment and range", async ({
  page,
}) => {
  await page.goto("/demo");
  const timeline = page.getByRole("region", { name: "Activity timeline" });
  const group = timeline.getByRole("group", { name: "Group activity by" });
  const pets = group.getByRole("button", { name: "Pets", exact: true });
  const devices = group.getByRole("button", { name: "Devices" });
  const selected = timeline.locator(
    '[data-timeline-marker][aria-pressed="true"]',
  );
  await expect(pets).toHaveAttribute("aria-pressed", "true");
  const miso = timeline
    .getByRole("group", { name: "Miso" })
    .getByRole("button", { name: /^Miso, / });
  const day = page.locator(".today-events");
  await miso.click();
  await expect(miso).toHaveAttribute("aria-pressed", "true");
  await expect(
    day.getByRole("heading", { name: /^Miso · 1 moment$/ }),
  ).toBeVisible();
  await day.getByRole("button", { name: "Show all moments in range" }).click();
  await expect(miso).toHaveAttribute("aria-pressed", "false");
  await timeline
    .getByRole("group", { name: "Miso" })
    .locator("[data-timeline-marker]")
    .click();
  await expect(selected).toHaveAccessibleName(/07:48.*Miso/);
  await timeline.getByRole("button", { name: "1 hour", exact: true }).click();
  const range = timeline.locator(".timeline-window span");
  const window = await range.textContent();
  await devices.click();
  await expect(devices).toHaveAttribute("aria-pressed", "true");
  await expect(selected).toHaveAccessibleName(/07:48.*Miso/);
  await expect(
    timeline.getByRole("group", { name: "The breakfast nook" }),
  ).toBeVisible();
  await expect(
    timeline.getByRole("group", { name: "The watering hole" }),
  ).toHaveCount(0);
  await expect(range).toHaveText(window!);
  await pets.click();
  await expect(selected).toHaveAccessibleName(/07:48.*Miso/);
  await expect(range).toHaveText(window!);
  await timeline.getByRole("button", { name: "Full day" }).click();
  await expect(
    timeline.getByRole("button", {
      name: /^(Previous moment|Next moment|Zoom in on this group)$/,
    }),
  ).toHaveCount(0);
  await expect(timeline.getByText(/^\d+\s*\/\s*\d+$/)).toHaveCount(0);
  await selected.press("ArrowRight");
  await expect(selected).toHaveAccessibleName(/08:21.*Clover/);
  await selected.press("ArrowLeft");
  await expect(selected).toHaveAccessibleName(/07:48.*Miso/);
  await expect(
    timeline.getByRole("button", { name: /Play moment/ }),
  ).toBeDisabled();
});

test("the timeline fits narrow viewports and groups close moments without losing either", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/demo");
  const timeline = page.getByRole("region", { name: "Activity timeline" });
  const group = timeline.getByRole("group", { name: "Group activity by" });
  await group.getByRole("button", { name: "Devices" }).click();
  const marks = timeline.locator("[data-timeline-marker]");
  await expect(marks).toHaveCount(1);
  await expect(marks).toHaveAccessibleName(/2 grouped moments/);
  await expect(
    timeline.getByRole("button", { name: "Zoom in on this group" }),
  ).toHaveCount(0);
  await timeline.getByRole("button", { name: "6 hours" }).click();
  await expect(
    timeline.getByRole("button", { name: "6 hours" }),
  ).toHaveAttribute("aria-pressed", "true");
  await timeline
    .locator('[data-timeline-marker][aria-pressed="true"]')
    .press("ArrowLeft");
  await expect(
    timeline.getByRole("button", { name: /Play moment at 07:48/ }),
  ).toBeVisible();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of ["Pets", "Devices"]) {
      await group.getByRole("button", { name, exact: true }).click();
      await expect
        .poll(() => timeline.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBeLessThanOrEqual(1);
      await expect(
        timeline.getByRole("button", { name: /Play moment at 07:48/ }),
      ).toBeVisible();
    }
  }
});

test("arrow keys select and focus the next chronological marker", async ({
  page,
}) => {
  await page.goto("/demo");
  const timeline = page.getByRole("region", { name: "Activity timeline" });
  const miso = timeline
    .getByRole("group", { name: "Miso" })
    .locator("[data-timeline-marker]");
  const clover = timeline
    .getByRole("group", { name: "Clover" })
    .locator("[data-timeline-marker]");
  await clover.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(miso).toBeFocused();
  await expect(miso).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowRight");
  await expect(clover).toBeFocused();
  await expect(clover).toHaveAttribute("aria-pressed", "true");
  await expect(
    timeline.getByRole("button", { name: /Play moment at 08:21/ }),
  ).toBeVisible();
});

test("a selected group shows every clip, scopes navigation and returns to all moments", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/demo");
  const timeline = page.getByRole("region", { name: "Activity timeline" });
  await timeline.getByRole("button", { name: "Devices", exact: true }).click();
  const marker = timeline.getByRole("button", { name: /2 grouped moments/ });
  await marker.click();
  const strip = timeline.getByRole("group", { name: /Grouped moments for/ });
  await expect(
    strip.getByRole("button", { name: /Play moment at/ }),
  ).toHaveCount(2);
  await expect(
    strip.getByRole("button", {
      name: /Previous moment|Next moment|Zoom in on this group/,
    }),
  ).toHaveCount(0);
  await expect(strip.getByText(/^\d+\s*\/\s*\d+$/)).toHaveCount(0);
  await marker.press("ArrowLeft");
  await expect(
    strip.getByRole("button", { name: /Play moment at 07:48/ }),
  ).toHaveAttribute("aria-current", "true");
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(strip).toBeVisible();
    await expect
      .poll(() => timeline.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
  }
  await strip.getByRole("button", { name: "All moments" }).click();
  await expect(strip).toHaveCount(0);
  await expect(
    timeline.getByRole("button", { name: /Play moment at 07:48/ }),
  ).toBeVisible();
});
