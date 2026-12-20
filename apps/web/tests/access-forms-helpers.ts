import { createClient } from "@libsql/client";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

const npub = "npub1" + "q".repeat(58);
const nostrUrl = "https://primal.net/p/" + npub;
const image = "/brand/niblie-ginger-180.png";

// Seed the isolated owner locally so neither test needs Nostr relays.
export async function checkProfileRemoval(
  alice: APIRequestContext,
  origin: string,
) {
  if (process.env.TEST_BASE_URL || origin !== "http://localhost:3001")
    throw Error("Local test database only.");
  const path = "/api/v1/profile";
  const read = async () => (await alice.get(path)).json();
  const owner = await read();
  expect(owner.email).toMatch(/^test-[a-f0-9-]+@example\.test$/);
  const display = await (await alice.get("/api/v1/preferences")).json();
  const sqlite = createClient({ url: "file:./data/test.db" });
  try {
    const update = await sqlite.execute({
      sql: "UPDATE user SET image = ? WHERE id = ? AND email = ?",
      args: [image, owner.id, owner.email],
    });
    expect(update.rowsAffected).toBe(1);
    await sqlite.execute({
      sql: "INSERT INTO user_preferences (user_id, nostr_url) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET nostr_url=excluded.nostr_url",
      args: [owner.id, nostrUrl],
    });
  } finally {
    sqlite.close();
  }
  const patch = (data: object, from = origin) =>
    alice.patch(path, { headers: { Origin: from }, data });
  expect(
    (await patch({ unlinkNostr: true }, "https://untrusted.example")).status(),
  ).toBe(403);
  expect((await patch({ unlinkNostr: true, nostrNpub: npub })).status()).toBe(
    400,
  );
  expect(
    (await patch({ removeImage: true, useNostrImage: true })).status(),
  ).toBe(400);
  expect((await patch({ removeImage: "true" })).status()).toBe(400);
  expect((await patch({ name: owner.name })).status()).toBe(200);
  expect(await read()).toMatchObject({ nostrUrl, image });
  expect((await patch({ unlinkNostr: true })).status()).toBe(200);
  expect(await read()).toMatchObject({ nostrUrl: null, image });
  expect((await patch({ removeImage: true })).status()).toBe(200);
  expect(await read()).toMatchObject({
    name: owner.name,
    nostrUrl: null,
    image: null,
  });
  expect(await (await alice.get("/api/v1/preferences")).json()).toEqual(
    display,
  );
}

export async function checkAccessForms(page: Page, origin: string) {
  const food = {
    id: "00000000-0000-4000-8000-000000000042",
    name: "Test food",
    nutrition: { proteinPercent: 24 },
  };
  const member = {
    id: "fixture",
    name: "Test relative",
    email: "relative@example.test",
    role: "viewer",
  };
  let roleChanges = 0;
  const profileChanges: object[] = [];
  const preferences = {
    feedingProblem: true,
    lowWater: true,
    quietHours: true,
    quietStart: "22:00",
    quietEnd: "07:00",
    timeZone: "Europe/London",
  };
  let saved: object | undefined;
  let follows: object = { petIds: [], deviceIds: [], cameraTypes: {} };
  let followAttempts = 0;
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path === "/api/v1/foods") return json({ foods: [food] });
    if (path === "/api/v1/foods/" + food.id)
      return json({ food, photos: [], canEdit: true });
    if (path === "/api/v1/foods/" + food.id + "/calibrations")
      return json({ calibrations: [] });
    if (path === "/api/v1/family")
      return json({ canInvite: true, members: [member], invitations: [] });
    if (path === "/api/v1/family/members/fixture") {
      roleChanges++;
      member.role = req.postDataJSON().role;
      return json({ saved: true });
    }
    if (path === "/api/v1/profile") {
      if (req.method() === "PATCH") {
        profileChanges.push(req.postDataJSON());
        return json({ saved: true });
      }
      return json({
        id: "fixture",
        name: "Test owner",
        email: "owner@example.test",
        nostrUrl,
        image,
      });
    }
    if (path === "/api/v1/notifications/activity") {
      if (req.method() === "PUT") {
        if (++followAttempts === 1) return route.fulfill({ status: 503 });
        follows = req.postDataJSON();
      }
      return json({
        pets: [{ id: "pet1", name: "Miso", species: "Cat", color: "#f00" }],
        devices: [{ id: "camera1", name: "Garden camera", kind: "camera" }],
        ...follows,
      });
    }
    if (path === "/api/v1/notifications/recent") {
      return json({
        events: [
          {
            id: "00000000-0000-4000-8000-000000000048",
            deviceId: "camera1",
            deviceName: "Garden camera",
            startedAt: "2026-02-14T11:25:00Z",
            petNames: ["Miso"],
            suggested: true,
          },
        ],
      });
    }
    if (path === "/api/v1/notifications/preferences") {
      if (req.method() === "PUT") {
        saved = req.postDataJSON();
        return json({ saved: true });
      }
      return json({ preferences, deliveryReady: false });
    }
    return req.method() === "GET" ? route.fallback() : route.abort();
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const go = (path: string) => page.goto(origin + "/app/" + path);
  const dialog = page.getByRole("dialog");
  await page.setViewportSize({ width: 390, height: 815 });
  await go("notifications");
  await expect(
    page.getByText("Server push is off", { exact: true }),
  ).toBeInViewport();
  await expect(page.getByRole("switch")).toHaveCount(2);
  await expect(
    page.getByText("Quiet hours end the following day."),
  ).toBeVisible();
  const pet = page.getByRole("checkbox", { name: "Follow Miso" });
  const camera = page.getByRole("checkbox", { name: "Follow Garden camera" });
  const saveFollows = button("Save follows");
  await expect(pet).not.toBeChecked();
  await expect(camera).not.toBeChecked();
  await expect(saveFollows).toBeDisabled();
  await pet.check();
  await button("Discard").click();
  await expect(pet).not.toBeChecked();
  await pet.check();
  await camera.check();
  const cars = page.getByRole("checkbox", { name: "Garden camera · Vehicles" });
  await expect(cars).toBeChecked();
  await cars.uncheck();
  await page.getByLabel("Until", { exact: true }).fill("22:00");
  await button("Save preferences").click();
  await expect(page.getByText(/Choose different start/)).toBeVisible();
  expect(saved).toBeUndefined();
  await page.getByLabel("Until", { exact: true }).fill("08:00");
  await button("Save preferences").click();
  await expect(page.getByText(/Server push is still off/)).toBeVisible();
  expect(saved).toMatchObject({ ...preferences, quietEnd: "08:00" });

  expect(followAttempts).toBe(0);
  await expect(pet).toBeChecked();
  await saveFollows.click();
  await expect(page.getByText(/Couldn’t save your follows/)).toBeVisible();
  await expect(pet).toBeChecked();
  await expect(camera).toBeChecked();
  await saveFollows.click();
  await expect(page.getByText("Follows saved.")).toBeVisible();
  expect(follows).toEqual({
    petIds: ["pet1"],
    deviceIds: ["camera1"],
    cameraTypes: { camera1: ["animal", "person", "motion"] },
  });
  await expect(cars).not.toBeChecked();
  await page.getByText(/Recent activity · Last 24 hours/).click();
  await expect(
    page.getByRole("link", { name: /AI suggests Miso.*Garden camera/ }),
  ).toHaveAttribute("href", "/moments/00000000-0000-4000-8000-000000000048");
  const panel = page.getByRole("region", { name: "Follow activity" });
  await page.setViewportSize({ width: 320, height: 740 });
  expect(
    await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await page.setViewportSize({ width: 390, height: 815 });
  await pet.uncheck();
  await camera.uncheck();
  await saveFollows.click();
  await expect(page.getByText("Activity alerts are off.")).toBeVisible();
  expect(follows).toEqual({ petIds: [], deviceIds: [], cameraTypes: {} });
  expect(saved).toMatchObject({ ...preferences, quietEnd: "08:00" });

  await page.evaluate(() => window.scrollTo(0, 0));
  for (const selector of [".account-menu", ".household-switcher"]) {
    const menu = page.locator(selector);
    const trigger = menu.locator("summary");
    await trigger.click();
    await expect(menu).toHaveJSProperty("open", true);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveJSProperty("open", false);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await page.mouse.click(6, 400);
    await expect(menu).toHaveJSProperty("open", false);
  }
  await go("foods");
  const add = button("Add food");
  await add.click();
  const name = dialog.getByLabel("Food name");
  await expect(name).toBeFocused();
  await name.fill("Cancelled");
  await button("Cancel").click();
  await expect(add).toBeFocused();
  await add.click();
  await expect(name).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  await go("foods/" + food.id);
  const edit = button("Edit food & nutrition");
  await edit.click();
  const protein = dialog.getByLabel("Protein (%)");
  await expect(button("Save food")).toBeInViewport();
  await protein.fill("12");
  await button("Cancel").click();
  await edit.click();
  await expect(protein).toHaveValue("24");
  await button("Close food editor").click();
  await button("Calibrate food").click();
  await expect(dialog.getByLabel("Actual weighed sample (g)")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button("Calibrate food")).toBeFocused();

  await go("settings");
  const access = page.getByLabel("Access for Test relative");
  await access.selectOption("admin");
  await expect(dialog.getByText(/manage devices/)).toBeVisible();
  await button("Cancel").click();
  await expect(access).toHaveValue("viewer");
  expect(roleChanges).toBe(0);
  await access.selectOption("editor");
  await button("Change access").click();
  await expect(access).toHaveValue("editor");
  expect(roleChanges).toBe(1);

  await go("profile");
  await button("Unlink Nostr").click();
  await button("Remove profile photo").click();
  page.once("dialog", (prompt) => prompt.dismiss());
  await button("Save profile").click();
  expect(profileChanges).toHaveLength(0);
  page.once("dialog", (prompt) => prompt.accept());
  await button("Save profile").click();
  await expect
    .poll(() => profileChanges)
    .toEqual([{ name: "Test owner", unlinkNostr: true, removeImage: true }]);
}
