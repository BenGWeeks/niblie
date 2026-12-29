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
  const scheduled = { ...feeder, id: "testscheduled" };
  const devices = [camera, feeder, scheduled];
  const recordings = [32, 16].map((second, i) => ({
    id: "moment" + i,
    deviceId: camera.id,
    source: "animal-camera",
    startedAt: `2026-01-15T12:05:${second}Z`,
    durationSeconds: 29,
    recognition: {
      status: "matched",
      maxVisibleAnimals: 1,
      matches: [
        {
          petId: pets[i].id,
          preview: {
            frame: i,
            phase: "middle",
            box: i ? [1, 1, 62, 81] : [250, 75, 630, 465],
            detectionScore: 0.95,
          },
        },
      ],
    },
  }));
  const daily = recordings.slice();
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
    "/devices/testscheduled": {
      device: scheduled,
      canManage: true,
      details: {
        feedingPlans: [
          {
            time: "08:00",
            days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
            label: "Breakfast",
            amount: 1,
            unit: "portions",
          },
        ],
      },
    },
    "/devices/testscheduled/food": { assignments: [] },
    "/foods": { foods: [] },
    "/pets/pet0": { pet: pets[0], canEdit: true },
    "/pets/pet0/weights": { weights: [] },
    "/pets/pet0/references": { photos },
    "/pets/pet0/notes": { notes: [] },
    "/pets/pet0/summary": { day: "2026-01-15", summary: "A calm day." },
    "/day": { pets, devices, recordings: daily, canEdit: true },
  };
  let reserved = false;
  let discovery: "before" | "after" | undefined;
  const decisions: string[] = [];
  let correction: unknown;
  const mock = async (route: Route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.slice("/api/v1".length);
    if (path.endsWith("/claim"))
      return route.fulfill({
        json: {
          claimed: !reserved || !path.includes("moment0"),
          waiting: recordings.length,
        },
      });
    // Keep keyboard and swipe decisions inside the mock, even on a signed-in page.
    if (request.method() === "PATCH" && path.startsWith("/recordings/")) {
      const decision = request.postDataJSON();
      if (decision.undo) {
        expect(decision.undo).toBe("last-answer");
        recordings.unshift(daily[0]);
        decisions.pop();
        return route.fulfill({ json: { saved: true } });
      }
      if (decision.skip) {
        expect(decision.target).toBe("middle_0_250_75_630_465");
        return route.fulfill({ json: { saved: true, retry: true } });
      }
      decisions.push(
        decision.still
          ? (decision.still.petId ?? "dismiss")
          : decision.rejectSuggestion
            ? "dismiss"
            : decision.petIds?.[0],
      );
      const index = recordings.findIndex((r) => path === `/recordings/${r.id}`);
      if (index !== -1) recordings.splice(index, 1);
      else {
        correction = decision;
        const i = daily.findIndex((r) => path === `/recordings/${r.id}`);
        if (i !== -1) Object.assign(daily[i], { petIds: decision.petIds });
      }
      return route.fulfill({ json: { saved: true, undo: "last-answer" } });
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
    if (path === "/day" && url.searchParams.has("deviceId")) {
      const requested = url.searchParams.get("date");
      const selected = url.searchParams.get("deviceId");
      return route.fulfill({
        json: {
          pets,
          devices,
          recordings: daily.filter(
            (r) =>
              r.deviceId === selected && r.startedAt.slice(0, 10) === requested,
          ),
          canEdit: true,
        },
      });
    }
    if (path === "/recordings" && discovery) {
      const show =
        discovery === "after" && url.searchParams.get("discovery") === "1";
      return route.fulfill({
        json: {
          devices,
          recordings: show
            ? [
                {
                  ...recordings[0],
                  animalReview: "unidentified",
                  identifyAnimal: true,
                  recognition: {
                    status: "uncertain",
                    presenceVerified: true,
                    maxVisibleAnimals: 1,
                    matches: [],
                  },
                },
              ]
            : [],
        },
      });
    }
    if (path === "/recordings")
      return route.fulfill({
        json: {
          devices,
          recordings:
            url.searchParams.get("deviceId") === feeder.id ? [] : recordings,
        },
      });
    return route.fulfill({ json: fixtures[path] ?? {} });
  };
  // Reuse the signed-in session across synthetic UI reloads so this test
  // doesn't exhaust the shared auth limit for later security tests.
  const session = await page.request.get(origin + "/api/auth/get-session");
  expect(session.ok()).toBeTruthy();
  const data = await session.json();
  expect(data?.user?.id).toBeTruthy();
  const sessionUrl = "**/api/auth/get-session*";
  const readSession = (route: Route) => route.fulfill({ json: data });
  await page.route(sessionUrl, readSession);
  await page.route("**/api/v1/**", mock);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + "/app/devices/testcamera");
    const clips = page.locator(".pet-moment-image");
    await expect(clips).toHaveCount(2);
    const calendar = page.locator(".device-overview-grid > .device-activity");
    const picker = calendar.getByLabel("Choose day");
    await picker.fill("2026-01-15");
    await expect(calendar.locator("[data-timeline-marker]")).toHaveCount(2);
    await expect(
      calendar.getByRole("group", { name: "Group activity by" }),
    ).toHaveCount(0);
    await calendar.getByRole("button", { name: "Previous day" }).click();
    await expect(picker).toHaveValue("2026-01-14");
    await expect(
      calendar.getByText("No saved moments in this period."),
    ).toBeVisible();
    // The archive retains its own date range, independent of the calendar.
    await expect(clips).toHaveCount(2);
    await calendar.getByRole("button", { name: "Next day" }).click();
    await expect(calendar.locator("[data-timeline-marker]")).toHaveCount(2);
    await calendar.getByRole("button", { name: "Last 24 hours" }).click();
    await expect(picker).toHaveCount(0);
    await calendar.getByRole("button", { name: "Today" }).click();
    await expect(picker).toHaveValue(
      await picker.evaluate((input: HTMLInputElement) => input.max),
    );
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
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(origin + "/app/devices/testscheduled");
    const timeline = page.getByRole("region", { name: "Activity timeline" });
    await picker.fill("2026-01-15");
    await expect(timeline).toContainText("Thu 08:00");
    await expect(timeline.locator("[data-timeline-marker]")).toHaveCount(0);
    await expect
      .poll(() => calendar.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1);
    await calendar.getByRole("button", { name: "Previous day" }).click();
    await expect(timeline).toContainText("Wed 08:00");
    await expect(timeline.locator("[data-scheduled-feed]")).toHaveCSS(
      "border-left-style",
      "dashed",
    );
    await expect(timeline).toContainText(
      /Scheduled feeds.*08:00.*Delivery unverified/,
    );
    await expect(
      timeline.getByRole("group", { name: "Group activity by" }),
    ).toHaveCount(0);
    expect(
      await timeline.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBeTruthy();
    await page.addInitScript(() => {
      if (location.pathname === "/app/training") Math.random = () => 0;
    });
    await page.setViewportSize({ width: 390, height: 844 });
    discovery = "before";
    await page.goto(origin + "/app/training");
    await expect(page.getByText("No more guesses to review")).toBeVisible();
    if (process.env.REVIEW_EVIDENCE)
      await page.screenshot({ path: "/tmp/d-before.png" });
    discovery = "after";
    await page.reload();
    await expect(page.getByText("Which animal is this?")).toBeVisible();
    await expect(page.locator(".training-nope")).toHaveCount(0);
    if (process.env.REVIEW_EVIDENCE)
      await page.screenshot({ path: "/tmp/d-after.png" });
    await page.locator(".training-identify").click();
    await expect(page.locator(".training-correction")).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.locator(".training-skip").click();
    await expect(page.locator(".training-identify")).toHaveCount(0);
    discovery = undefined;
    await page.reload();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".training-identify")).toBeEnabled();
    if (process.env.REVIEW_EVIDENCE)
      await page.screenshot({ path: "/tmp/lease-before.png" });
    if (process.env.REVIEW_EVIDENCE) {
      await page.screenshot({ path: "/tmp/visit-before.png" });
      const other = recordings.pop()!;
      await page.reload();
      await expect(page.locator(".training-identify")).toBeEnabled();
      await expect(page.locator(".training-queue-count")).toContainText(
        "1 guess waiting",
      );
      await page.screenshot({ path: "/tmp/visit-after.png" });
      recordings.push(other);
    }
    reserved = true;
    await page.reload();
    await expect(page.locator(".training-guess h3")).toContainText("Clover");
    await expect(page.locator(".training-identify")).toBeEnabled();
    if (process.env.REVIEW_EVIDENCE)
      await page.screenshot({ path: "/tmp/lease-after.png" });
    reserved = false;
    await page.reload();
    const identify = page.locator(".training-identify");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(identify).toBeEnabled();
    if (process.env.REVIEW_EVIDENCE)
      await page.screenshot({ path: "/tmp/review-before.png" });
    await expect(page.locator(".training-guess h3")).toContainText("Miso");
    Object.assign(recordings[0].recognition, { trainingState: "confident" });
    await page.reload();
    await expect(page.locator(".training-guess h3")).toContainText("Clover");
    await expect(identify).toBeEnabled();
    if (process.env.REVIEW_EVIDENCE)
      await page.screenshot({ path: "/tmp/review-after.png" });
    Reflect.deleteProperty(recordings[0].recognition, "trainingState");
    await page.reload();
    await expect(identify).toBeEnabled();
    if (process.env.REVIEW_EVIDENCE)
      await page.screenshot({ path: "/tmp/skip-before.png" });
    const skipped = page.waitForResponse(
      (r) =>
        r.url().endsWith("/recordings/moment0") &&
        r.request().method() === "PATCH",
    );
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    expect((await skipped).ok()).toBe(true);
    await expect(page.locator(".training-guess h3")).toContainText("Clover");
    await expect(identify).toBeEnabled();
    if (process.env.REVIEW_EVIDENCE)
      await page.screenshot({ path: "/tmp/skip-after.png" });
    await page.reload();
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
    await expect(page.locator(".training-guess")).toContainText(camera.name);
    const photo = page.locator(".training-still");
    const outline = photo.locator(".training-outline");
    const frame = photo.locator("img");
    await expect(frame).toHaveAttribute(
      "src",
      /review=scene&overlay=client&target=/,
    );
    async function checkOutline() {
      await expect(outline).toBeVisible();
      await expect(outline).toHaveCSS("box-shadow", /180, 255, 175.*2px/);
      const image = await frame.boundingBox(),
        box = await outline.boundingBox();
      const detect = [
        ((box!.x - image!.x) / image!.width) * 960,
        ((box!.y - image!.y) / image!.height) * 540,
        (box!.width / image!.width) * 960,
        (box!.height / image!.height) * 540,
      ];
      for (const [i, value] of [250, 75, 380, 390].entries())
        expect(Math.abs(detect[i] - value)).toBeLessThan(2);
      return box!.width;
    }
    const closeWidth = await checkOutline();
    await photo.getByRole("button", { name: "Full frame" }).click();
    await expect(photo).toHaveAttribute("data-closeup", "false");
    expect(await checkOutline()).toBeLessThan(closeWidth);
    await photo.getByRole("button", { name: "Close-up" }).click();
    await expect(photo).toHaveAttribute("data-closeup", "true");
    await checkOutline();
    const hint = photo.locator(".training-gesture");
    await expect(hint).toHaveAttribute("data-hint", "");
    await expect(hint).toHaveAttribute("data-hint", "intro", { timeout: 8000 });
    const touch = { clientX: 128, clientY: 60, pointerType: "touch" };
    await photo.dispatchEvent("pointerdown", touch);
    await photo.dispatchEvent("pointerup", touch);
    await expect(card.locator("video")).toBeVisible();
    await expect(photo).toBeHidden();
    await expect(card).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(photo).toBeVisible();
    await checkOutline();
    await expect(identify).toBeEnabled();
    await expect(card).toBeFocused();
    const width = await card.evaluate((el) => el.clientWidth);
    await photo.dispatchEvent("pointerdown", touch);
    await photo.dispatchEvent("pointermove", {
      ...touch,
      clientX: 128 + width / 2,
    });
    await expect(card).toHaveAttribute("data-answer", "Yes");
    expect(
      await card.evaluate((el) => el.style.getPropertyValue("--drag")),
    ).toBe("100%");
    await photo.dispatchEvent("pointercancel", touch);
    await expect(card).not.toHaveAttribute("data-answer", "Yes");
    expect(decisions).toEqual([]);
    await card.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".training-guess h3")).toHaveText(
      "Is this Clover?",
    );
    await expect(identify).toBeEnabled();
    await expect(card).toBeFocused();
    const undo = page.getByRole("button", {
      name: "Undo",
      exact: true,
      includeHidden: true,
    });
    await expect(undo).toBeInViewport({ ratio: 1 });
    const pageHeight = () =>
      page.evaluate(() => document.documentElement.scrollHeight);
    const withButton = await pageHeight();
    if (process.env.REVIEW_EVIDENCE)
      await page.screenshot({ path: "/tmp/undo-after.png" });
    await undo.evaluate((el) => (el.style.display = "none"));
    expect(await pageHeight()).toBe(withButton);
    if (process.env.REVIEW_EVIDENCE)
      await page.screenshot({ path: "/tmp/undo-before.png" });
    await undo.evaluate((el) => (el.style.display = ""));
    await undo.click();
    await expect(page.locator(".training-guess h3")).toContainText("Miso");
    await expect(identify).toBeEnabled();
    await card.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".training-guess h3")).toContainText("Clover");
    await expect(identify).toBeEnabled();
    const still = page.locator(".training-still");
    await expect(outline).toBeVisible();
    await expect(still.getByRole("button", { name: "Full frame" })).toHaveCount(
      0,
    );
    await still.dispatchEvent("pointerdown", {
      clientX: 180,
      clientY: 60,
      pointerType: "touch",
    });
    await still.dispatchEvent("pointermove", {
      clientX: 180 - width / 2,
      clientY: 61,
      pointerType: "touch",
    });
    await expect(card).toHaveAttribute("data-answer", "No");
    expect(
      await card.evaluate((el) => el.style.getPropertyValue("--drag")),
    ).toBe("-100%");
    expect(decisions).toEqual(["pet0"]);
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
    const marker = timeline.locator("[data-timeline-marker]");
    await expect(marker).toHaveCount(1);
    await expect(marker).toHaveAccessibleName(
      /Studio camera.*Miso.*AI suggestion/,
    );
    await expect(
      timeline.getByRole("group", { name: "Group activity by" }),
    ).toHaveCount(0);
    await expect(page.getByLabel("Event type", { exact: true })).toHaveCount(0);
    await timeline.getByRole("button", { name: /Play moment at/ }).click();
    const choices = player.locator(".animal-review-choices");
    await choices.getByRole("button", { name: /Miso/ }).click();
    await choices.getByRole("button", { name: /Clover/ }).click();
    await player.getByRole("button", { name: "Save familiar faces" }).click();
    await expect(player).toHaveCount(0);
    await expect(timeline).toContainText("No sightings of Miso");
    expect(correction).toMatchObject({
      petIds: ["pet1"],
      expectedGuess: { petIds: ["pet0"], version: null },
    });
    await expect(marker).toHaveCount(0);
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
    await page.unroute(sessionUrl, readSession);
    await page.unroute("**/api/v1/**", mock);
    if (original) await page.setViewportSize(original);
  }
}
