import { expect, type Page } from "@playwright/test";
import sharp from "sharp";
/** Synthetic API fixtures exercise real forms/charts without changing a household. */
export async function checkProfileForms(page: Page, origin: string) {
  page.setDefaultTimeout(10000);
  const petId = "11111111-1111-4111-8111-111111111111",
    deviceId = "22222222-2222-4222-8222-222222222222",
    foodA = "33333333-3333-4333-8333-333333333333",
    foodB = "44444444-4444-4444-8444-444444444444";
  let identifyingFeatures = "";
  let target: number | null = null,
    currentFood = foodA,
    lastProfile: Record<string, unknown> | null = null;
  const notes: {
    id: string;
    occurredOn: string;
    source: string;
    body: string;
  }[] = [];
  const linked = "npub1" + "q".repeat(58),
    profile = {
      name: "Demo owner",
      email: "demo@example.test",
      image: null,
      nostrUrl: "https://njump.me/" + linked,
    };
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    let body: unknown;
    if (path === `/api/v1/pets/${petId}`) {
      if (request.method() === "PATCH") {
        const input = request.postDataJSON();
        if (typeof input.identifyingFeatures === "string")
          identifyingFeatures = input.identifyingFeatures;
        target =
          input.targetWeightKg == null
            ? null
            : Math.round(input.targetWeightKg * 1000);
        body = { saved: true };
      } else
        body = {
          pet: {
            id: petId,
            name: "Demo cat",
            identifyingFeatures,
            species: "Cat",
            color: "Grey",
            targetWeightGrams: target,
          },
          canEdit: true,
        };
    } else if (path === `/api/v1/pets/${petId}/intake`) {
      body = {
        days: [35, 49, 39, null, 55, 38, 46].map((high, i) => ({
          day: "2026-01-0" + (i + 1),
          high,
          low: high === null ? null : high - 6,
          visits: high
            ? ["06:30", "12:00", "18:00"].map((time, j) => ({
                time,
                high: j === 2 ? high - 20 : 10,
                low: j === 2 ? high - 22 : 8,
                provisional: false,
              }))
            : [],
        })),
        target: 45,
        plan: { manual: 45 },
        foods: [],
        weight: 4000,
      };
    } else if (path === `/api/v1/pets/${petId}/weights`)
      body = {
        weights: [
          { id: "w1", grams: 3100, measuredAt: "2026-01-01T12:00:00Z" },
          { id: "w2", grams: 3030, measuredAt: "2026-02-01T12:00:00Z" },
        ],
      };
    else if (path === `/api/v1/pets/${petId}/references`) body = { photos: [] };
    else if (path === `/api/v1/pets/${petId}/notes`) {
      if (request.method() === "POST") {
        notes.push({ ...request.postDataJSON(), id: "note-one" });
        body = { saved: true };
      } else body = { notes };
    } else if (path === `/api/v1/pets/${petId}/notes/note-one`) {
      Object.assign(notes[0], request.postDataJSON());
      body = { saved: true };
    } else if (path === `/api/v1/devices/${deviceId}`)
      body = {
        device: {
          id: deviceId,
          name: "Demo feeder",
          kind: "feeder",
          enabled: true,
        },
        canManage: true,
        details: {
          feedingPlans: [],
          scheduleSource: null,
          latestFeed: null,
          firmware: null,
          hardwareVersion: null,
          capturedAt: null,
          online: null,
          nextFeedingTime: null,
          nextFeedingQuantity: null,
          portionUnit: null,
        },
      };
    else if (path === "/api/v1/foods")
      body = {
        foods: [
          { id: foodA, name: "Demo food A", brand: null, calibrations: [] },
          { id: foodB, name: "Demo food B", brand: null, calibrations: [] },
        ],
      };
    else if (path === `/api/v1/devices/${deviceId}/food`) {
      if (request.method() === "PUT") {
        currentFood = request.postDataJSON().foodId;
        body = { saved: true };
      } else
        body = {
          assignments: [
            {
              foodId: currentFood,
              calibrationId: null,
              portionCalibrationId: null,
              endsAt: null,
            },
          ],
          portionCalibrations: [],
        };
    } else if (path === `/api/v1/devices/${deviceId}/food/calibration`)
      body = { saved: true };
    else if (path === "/api/v1/profile") {
      if (request.method() === "PATCH") {
        lastProfile = request.postDataJSON();
        profile.name = String(lastProfile?.name ?? profile.name);
        body = { saved: true };
      } else body = profile;
    } else {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  await page.goto(origin + `/app/pets/${petId}`);
  await page.getByRole("button", { name: "Edit pet", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit pet" });
  await edit
    .locator('[name="identifyingFeatures"]')
    .fill("White paws and a striped tail");
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(edit).not.toBeVisible();
  await expect(
    page
      .locator(".pet-description p")
      .filter({ hasText: "White paws and a striped tail" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit pet", exact: true }).click();
  await expect(edit.locator('[name="identifyingFeatures"]')).toHaveValue(
    "White paws and a striped tail",
  );
  await edit.getByRole("button", { name: "Cancel", exact: true }).click();
  const canvas = page.getByLabel("Demo cat's weight history", { exact: true });
  await expect(canvas).toBeVisible();
  const intake = page.getByRole("region", { name: /Estimated food intake/ });
  await expect(intake.getByText("Beta", { exact: true })).toBeVisible();
  await expect(intake).toContainText("Feeder visits alone");
  await expect(intake).toContainText("Daily guide · 45 g");
  await expect(intake.getByLabel("2026-01-04 · — g")).toBeVisible();
  await intake.getByRole("button", { name: /2026-01-05/ }).click();
  await expect(intake).toContainText("18:00 · 33–35 g");
  await intake.getByText("Set daily guide").click();
  await intake.locator('input[value="manual"]').evaluate((input) => {
    (input as HTMLInputElement).disabled = true;
  });
  await intake.getByRole("button", { name: "Save", exact: true }).click();
  await expect(intake.getByRole("alert")).toContainText(
    "Check the daily guide settings.",
  );
  await intake.getByText("Set daily guide").click();
  async function lineRows() {
    const { data, info } = await sharp(await canvas.screenshot())
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const rows: number[] = [];
    for (let y = 0; y < info.height; y++) {
      let hits = 0;
      for (let x = 0; x < info.width; x++) {
        const i = (y * info.width + x) * info.channels;
        if (
          Math.abs(data[i] - 161) < 10 &&
          Math.abs(data[i + 1] - 106) < 10 &&
          Math.abs(data[i + 2] - 40) < 10
        )
          hits++;
      }
      if (hits > 60) rows.push(y);
    }
    return rows;
  }
  async function editTarget(value: string) {
    await page
      .getByRole("button", { name: "Edit target weight", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Target weight",
      exact: true,
    });
    await dialog
      .getByLabel("Target weight in kilograms", { exact: true })
      .fill(value);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }
  await expect.poll(async () => (await lineRows()).length).toBe(0);
  await editTarget("3");
  await expect.poll(async () => (await lineRows()).length).toBeGreaterThan(0);
  const first = (await lineRows())[0];
  await editTarget("4");
  await expect.poll(async () => (await lineRows()).length).toBeGreaterThan(0);
  await expect.poll(async () => (await lineRows())[0]).not.toBe(first);
  await editTarget("3.05");
  await expect.poll(async () => (await lineRows()).length).toBeGreaterThan(0);
  await editTarget("");
  await expect.poll(async () => (await lineRows()).length).toBe(0);
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  let note = page.getByRole("dialog", { name: "Add note", exact: true });
  await note
    .getByRole("textbox", { name: "Note", exact: true })
    .fill("First observation");
  await note.getByRole("button", { name: "Save note", exact: true }).click();
  await expect(note).not.toBeVisible();
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  note = page.getByRole("dialog", { name: "Add note", exact: true });
  await expect(
    note.getByRole("textbox", { name: "Note", exact: true }),
  ).toHaveValue("");
  await note.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Edit note", exact: true }).click();
  note = page.getByRole("dialog", { name: "Edit note", exact: true });
  await note
    .getByRole("textbox", { name: "Note", exact: true })
    .fill("Discard this edit");
  await note.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Edit note", exact: true }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Edit note", exact: true })
      .getByRole("textbox", { name: "Note", exact: true }),
  ).toHaveValue("First observation");
  await page
    .getByRole("dialog", { name: "Edit note", exact: true })
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await page.goto(origin + `/app/devices/${deviceId}`);
  await page
    .getByRole("button", { name: "Calibrate food & portions", exact: true })
    .click();
  const calibration = page.getByRole("dialog", {
    name: "Calibrate food and portions",
    exact: true,
  });
  await calibration
    .getByLabel("Total measured weight (g), if weighed", { exact: true })
    .fill("40");
  await calibration
    .getByRole("combobox", { name: "What are you measuring?", exact: true })
    .selectOption("biscuit");
  await expect(
    calibration.getByLabel("Biscuits counted in this sample", { exact: true }),
  ).toHaveValue("");
  await expect(
    calibration.getByLabel("Actual weighed sample (g)", { exact: true }),
  ).toHaveValue("30");
  await calibration
    .getByLabel("Biscuits counted in this sample", { exact: true })
    .fill("133");
  await calibration
    .getByRole("combobox", { name: "What are you measuring?", exact: true })
    .selectOption("portion");
  await expect(
    calibration.getByLabel("Total measured weight (g), if weighed", {
      exact: true,
    }),
  ).toHaveValue("");
  await calibration
    .getByLabel("Total biscuits counted, across all bowls", { exact: true })
    .fill("48");
  await calibration
    .getByRole("button", { name: "Save calibration", exact: true })
    .click();
  await expect(calibration).not.toBeVisible();
  await page
    .getByRole("combobox", { name: "Food in this feeder", exact: true })
    .selectOption(foodB);
  await expect(
    page.getByRole("combobox", { name: "Food in this feeder", exact: true }),
  ).toHaveValue(foodB);
  await page
    .getByRole("button", { name: "Calibrate food & portions", exact: true })
    .click();
  await expect(
    calibration.getByLabel("Total biscuits counted, across all bowls", {
      exact: true,
    }),
  ).toHaveValue("");
  await calibration
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await page.goto(origin + "/app/profile");
  await page
    .locator(".personal-profile-form")
    .getByLabel("Name", { exact: true })
    .fill("Edited demo owner");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect.poll(() => lastProfile).toEqual({ name: "Edited demo owner" });
  await page
    .getByRole("button", { name: "Refresh Nostr photo", exact: true })
    .click();
  await expect
    .poll(() => lastProfile)
    .toMatchObject({ nostrNpub: linked, useNostrImage: true });
}
