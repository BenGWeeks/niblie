import { expect, type Page, type Route } from "@playwright/test";

// Signed-in UI only. All household data and media below are synthetic.
export async function checkMediaReview(page: Page, origin: string) {
  const original = page.viewportSize();
  const pets = ["Miso", "Clover", "Pip", "Pepper", "Luna"].map((name, i) => ({
    id: "pet" + i,
    name,
    species: "Cat",
    color: "#eed",
  }));
  const camera = {
    id: "testcamera",
    name: "Studio camera",
    kind: "camera",
    enabled: true,
  };
  const feeder = {
    id: "testfeeder",
    name: "Studio feeder",
    kind: "feeder",
    enabled: true,
  };
  const devices = [camera, feeder];
  const recordings = [32, 16].map((second, i) => ({
    id: "moment" + i,
    deviceId: camera.id,
    source: "animal-camera",
    startedAt: `2026-01-15T12:05:${second}Z`,
    durationSeconds: 29,
    recognition: { status: "matched", matches: [{ petId: pets[i].id }] },
  }));
  const photos = Array.from({ length: 53 }, (_, i) => ({
    id: "photo" + i,
    approved: i % 2 === 0,
  }));
  const frames = Array.from({ length: 6 }, (_, index) => ({
    index,
    seconds: index * 5,
    label: "Miso",
    source: "ai",
  }));
  const fixtures: Record<string, unknown> = {
    "/household": { id: "demo", name: "Example", role: "owner" },
    "/profile": { name: "Demo owner" },
    "/preferences": {
      preferences: { dateFormat: "uk", clock: "24", timeZone: "UTC" },
    },
    "/pets": { pets },
    "/devices": { devices },
    "/devices/testcamera": { device: camera, canManage: true, details: {} },
    "/devices/testfeeder": { device: feeder, canManage: true, details: {} },
    "/devices/testfeeder/food": { assignments: [] },
    "/foods": { foods: [] },
    "/pets/pet0": { pet: pets[0], canEdit: true },
    "/pets/pet0/weights": { weights: [] },
    "/pets/pet0/references": { photos },
    "/pets/pet0/notes": { notes: [] },
    "/pets/pet0/summary": { day: "2026-01-15", summary: "A calm day." },
    "/day": { pets, devices, recordings: [], canEdit: true },
  };
  const decisions: string[] = [];
  const mock = async (route: Route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.slice("/api/v1".length);
    // Keep keyboard and swipe decisions inside the mock, even on a signed-in page.
    if (request.method() === "PATCH" && path.startsWith("/recordings/")) {
      const decision = request.postDataJSON();
      decisions.push(
        decision.rejectSuggestion ? "dismiss" : decision.petIds?.[0],
      );
      const index = recordings.findIndex((r) => path === `/recordings/${r.id}`);
      if (index !== -1) recordings.splice(index, 1);
      return route.fulfill({ json: { saved: true } });
    }
    if (request.method() !== "GET") return route.abort();
    if (request.resourceType() === "image")
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#e8eddf"/></svg>',
      });
    if (path.endsWith("/media"))
      return route.fulfill({ status: 404, body: "" });
    if (path.endsWith("/frames")) return route.fulfill({ json: { frames } });
    if (path === "/recordings")
      return route.fulfill({
        json: {
          recordings:
            url.searchParams.get("deviceId") === feeder.id ? [] : recordings,
        },
      });
    return route.fulfill({ json: fixtures[path] ?? {} });
  };
  await page.route("**/api/v1/**", mock);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + "/app/devices/testcamera");
    const clips = page.locator(".pet-moment-image");
    await expect(clips).toHaveCount(2);
    await expect(clips.first()).toHaveAccessibleName(
      /12:05:32.+Studio camera.+AI suggests Miso/,
    );
    await clips.first().click();
    const player = page.locator(".moment-dialog");
    await expect(player.locator(".keyframe-strip button")).toHaveCount(6);
    for (const [width, height] of [
      [390, 844],
      [320, 740],
      [820, 900],
    ]) {
      await page.setViewportSize({ width, height });
      const video = await player.locator("video").boundingBox();
      expect(video!.width).toBeGreaterThan(Math.min(width - 76, 480));
      expect(video!.width / video!.height).toBeCloseTo(16 / 9, 1);
      await expect(player.locator(".animal-review-actions")).toBeInViewport({
        ratio: 0.99,
      });
    }
    await page.keyboard.press("Escape");
    await expect(clips.first()).toBeFocused();
    await page
      .getByLabel("Filter device moments by event")
      .selectOption("feed");
    await expect(
      page.getByText(/No recordings match these scheduled feed/),
    ).toBeVisible();
    await page.goto(origin + "/app/devices/testfeeder");
    await expect(
      page.getByRole("region", { name: "Feeding schedule" }),
    ).toBeVisible();
    await expect(
      page.locator(".device-activity,.device-moment-filters"),
    ).toHaveCount(0);
    await page.goto(origin + "/app/training");
    const identify = page.locator(".training-identify");
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [320, 740],
    ]) {
      await page.setViewportSize({ width, height });
      await identify.click();
      const panel = page.locator(".training-correction");
      await expect(panel).toBeFocused();
      const image = await page.locator(".training-still").boundingBox(),
        choices = await panel.boundingBox();
      expect(
        image!.y + image!.height <= choices!.y + 1 ||
          image!.x + image!.width <= choices!.x + 1,
      ).toBeTruthy();
      await expect(page.locator(".training-still")).toBeInViewport({
        ratio: 0.98,
      });
      await page.keyboard.press("Escape");
      await expect(identify).toBeFocused();
    }
    const card = page.locator(".training-card");
    await card.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".training-guess h3")).toHaveText("Clover");
    await expect(card).toBeFocused();
    const still = page.locator(".training-still");
    await still.dispatchEvent("pointerdown", {
      clientX: 180,
      clientY: 60,
      pointerType: "touch",
    });
    await still.dispatchEvent("pointerup", {
      clientX: 40,
      clientY: 61,
      pointerType: "touch",
    });
    await expect(page.getByText("No more guesses to review")).toBeVisible();
    expect(decisions).toEqual(["pet0", "dismiss"]);
    await page.goto(origin + "/app/pets/pet0");
    await expect(page.getByText("No measured weights yet.")).toBeVisible();
    await expect(page.locator(".pet-weight canvas")).toHaveCount(0);
    await page.getByRole("button", { name: "Gallery", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Gallery" })).toBeFocused();
    const thumbs = page.locator(".gallery-thumbnails button");
    await expect(thumbs).toHaveCount(24);
    await page.locator(".gallery-more").click();
    await expect(thumbs).toHaveCount(48);
    await thumbs.first().click();
    await expect(
      page.getByRole("dialog", { name: "Gallery photo" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(thumbs.first()).toBeFocused();
  } finally {
    await page.goto("about:blank");
    await page.unroute("**/api/v1/**", mock);
    if (original) await page.setViewportSize(original);
  }
}
