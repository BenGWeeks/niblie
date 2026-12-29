import { createHmac, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { test, expect, type APIRequestContext } from "@playwright/test";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "../src/lib/schema";
import { insertOwner } from "../scripts/owner-account";
import { mkdir, writeFile, rm, chmod, stat } from "node:fs/promises";
import sharp from "sharp";
import { checkLocalFeeder } from "./local-feeder-helpers";
import { checkHomeAssistant } from "./home-assistant-helpers";
import { checkActivityNotifications } from "./notification-helpers";
import { checkInvitation } from "./invitation-helpers";
import { checkAccessForms, checkProfileRemoval } from "./access-forms-helpers";
import { checkDashboard } from "./dashboard-helpers";
import { checkMediaReview } from "./media-review-helpers";
import { checkProfileForms } from "./profile-ui-helpers";
import { calendarDay } from "../src/lib/calendar-day";

const origin = process.env.TEST_BASE_URL ?? "http://localhost:3001";
const password = "local-test-password-strong-2026";
function totp(uri: string) {
  const secret = new URL(uri).searchParams.get("secret")!;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret.replace(/=+$/, "").toUpperCase())
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)),
  );
  const time = Buffer.alloc(8);
  time.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", key).update(time).digest();
  const offset = digest[digest.length - 1]! & 15;
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
}
// Provision independent owners locally. There is no public or test-only signup switch.
async function signInOwner(request: APIRequestContext, household: string) {
  if (process.env.TEST_BASE_URL) throw new Error("Test database only.");
  const email = `test-${randomUUID()}@example.test`;
  const sqlite = createClient({ url: "file:./data/test.db" });
  try {
    await drizzle(sqlite, { schema }).transaction((tx) =>
      insertOwner(tx, {
        name: "Test household owner",
        email,
        password,
        household,
      }),
    );
  } finally {
    sqlite.close();
  }
  const signIn = () =>
    request.post("/api/auth/sign-in/email", {
      headers: { Origin: origin },
      data: { email, password },
    });
  let response = await signIn();
  // Parallel households share one loopback IP. Honour Better Auth's rate limit
  // when creating local fixtures. Never retry device commands.
  if (response.status() === 429) {
    const seconds = Number(response.headers()["x-retry-after"]);
    if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 60) {
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000 + 150));
      response = await signIn();
    }
  }
  expect(response.status(), await response.text()).toBe(200);
  return email;
}
// Hold an independent SQLite writer past the 250 ms busy timeout. The
// caller verifies that one POST produces exactly one food and one sample.
async function createFoodDuringCleanup(request: APIRequestContext) {
  const cleanup = createClient({ url: "file:./data/test.db", timeout: 2000 });
  try {
    const lock = await cleanup.transaction("write");
    const [response] = await Promise.all([
      request.post("/api/v1/foods", {
        headers: { Origin: origin },
        data: { name: "Test biscuits", sampleGrams: 30, samplePieces: 133 },
      }),
      delay(400).then(() => lock.rollback()),
    ]);
    return response;
  } finally {
    cleanup.close();
  }
}

async function enroll(request: APIRequestContext) {
  const response = await request.post("/api/auth/two-factor/enable", {
    headers: { Origin: origin },
    data: { password },
  });
  expect(response.status(), await response.text()).toBe(200);
  const enabled = await response.json();
  const verified = await request.post("/api/auth/two-factor/verify-totp", {
    headers: { Origin: origin },
    data: { code: totp(enabled.totpURI) },
  });
  expect(verified.status(), await verified.text()).toBe(200);
  return enabled as { totpURI: string; backupCodes: string[] };
}
test("returning family members can sign in from a narrow phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await expect(page).toHaveURL(origin + "/login");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeInViewport();
  await expect(page.locator('a[href*="/register"]')).toHaveCount(0);
  await expect(
    page.getByText(/Open the invitation link from your family/),
  ).toBeVisible();
  for (const path of [
    "/register",
    "/register?next=/app",
    "/register?next=/invite/fabricated",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/(login|invite\/fabricated)$/);
    await expect(page.getByLabel("Your name")).toHaveCount(0);
  }
  for (const path of [
    "/demo",
    "/demo/about",
    "/login?next=/invite/fabricated",
  ]) {
    await page.goto(path);
    await expect(page.locator('a[href*="/register"]')).toHaveCount(0);
  }
});

test("public registration fails even with the legacy signup flag enabled", async ({
  request,
}) => {
  test.skip(!!process.env.TEST_BASE_URL, "Only in the isolated test database.");
  const email = `public-${randomUUID()}@example.test`;
  const data = { email, password, name: "Uninvited" };
  const headers = { Origin: origin };
  const signup = "/api/auth/sign-up/email";
  expect((await request.post(signup, { headers, data })).status()).toBe(403);
  expect(
    (
      await request.post(signup, {
        headers: { ...headers, "x-niblie-invitation": randomUUID() },
        data,
      })
    ).status(),
  ).toBe(403);
  const sqlite = createClient({ url: "file:./data/test.db" });
  try {
    expect(
      (
        await sqlite.execute({
          sql: "SELECT id FROM user WHERE email=?",
          args: [email],
        })
      ).rows,
    ).toHaveLength(0);
  } finally {
    sqlite.close();
  }
});

test("private endpoints require authentication", async ({ request }) => {
  for (const path of [
    "/api/v1/preferences",
    "/api/v1/household",
    "/api/v1/households",
    "/api/v1/integrations/home-assistant",
    "/api/v1/integrations/home-assistant/cameras",
    "/api/v1/recording-settings",
    "/api/v1/notifications/feeding",
    "/api/v1/notifications/activity",
    "/api/v1/notifications/recent",
    "/api/v1/notifications/phone",
    "/api/v1/recordings/unknown/frames",
    "/api/v1/foods",
    "/api/v1/foods/unknown",
    "/api/v1/foods/unknown/photos/unknown",
    "/api/v1/recordings/unknown",
    "/api/v1/devices/unknown/food",
    "/api/v1/devices/unknown/dispense",
    "/api/v1/pets",
    "/api/v1/devices",
    "/api/v1/recordings",
    "/api/v1/activity",
    "/api/v1/day?date=2026-01-15",
    "/api/v1/devices/unknown/snapshot",
    "/api/v1/devices/unknown/live/index.m3u8",
    "/api/v1/devices/unknown/live/playlist.m3u8?session=unknown",
    "/api/v1/devices/unknown/live/segment.ts?session=unknown&n=1",
    "/api/v1/recordings/unknown/media",
    "/api/v1/pets/unknown",
    "/api/v1/pets/unknown/weights",
    "/api/v1/pets/unknown/intake",
    "/api/v1/pets/unknown/references",
    "/api/v1/pets/unknown/references/unknown",
  ])
    expect((await request.get(path)).status()).toBe(401);
});
test("2FA enrollment is required, households are isolated and sign-in requires the second factor", async ({
  playwright,
  browser,
}) => {
  test.skip(!!process.env.TEST_BASE_URL, "Creates local household fixtures.");
  test.setTimeout(180000);
  const alice = await playwright.request.newContext({ baseURL: origin });
  const bob = await playwright.request.newContext({ baseURL: origin });
  const fresh = await playwright.request.newContext({ baseURL: origin });
  try {
    const email = await signInOwner(alice, "Test Home A");
    expect((await alice.get("/api/v1/pets")).status()).toBe(403);
    expect((await alice.get("/api/v1/devices/unknown/dispense")).status()).toBe(
      403,
    );
    expect(
      (await alice.get("/api/v1/devices/unknown/live/index.m3u8")).status(),
    ).toBe(403);
    const keys = await enroll(alice);
    expect(
      (await (await alice.get("/api/v1/preferences")).json()).preferences,
    ).toMatchObject({
      dateFormat: "uk",
      clock: "24",
      timeZone: "Europe/London",
    });
    expect(
      (
        await alice.put("/api/v1/preferences", {
          headers: { Origin: origin },
          data: { dateFormat: "uk", clock: "24", timeZone: "Invalid/Zone" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await alice.put("/api/v1/preferences", {
          headers: { Origin: origin },
          data: { dateFormat: "iso", clock: "12", timeZone: "Europe/Dublin" },
        })
      ).status(),
    ).toBe(200);
    expect(
      (await (await alice.get("/api/v1/preferences")).json()).preferences,
    ).toMatchObject({
      dateFormat: "iso",
      clock: "12",
      timeZone: "Europe/Dublin",
    });

    expect(await (await alice.get("/api/v1/household")).json()).toMatchObject({
      name: "Test Home A",
      role: "owner",
    });
    const petResponse = await alice.post("/api/v1/pets", {
      headers: { Origin: origin },
      data: { name: "Test Goat", species: "Goat", weightKg: 22 },
    });
    expect(petResponse.status()).toBe(201);
    const { pet } = await petResponse.json();
    expect((await alice.get("/api/v1/pets")).status()).toBe(200);
    expect((await alice.get("/api/v1/activity?days=7")).status()).toBe(200);
    expect((await alice.get("/api/v1/activity?days=999")).status()).toBe(400);
    expect(
      (
        await alice.post("/api/v1/devices", {
          headers: { Origin: origin },
          data: {
            name: "Unpaired camera",
            kind: "camera-feeder",
            streamKey: "another-households-camera",
          },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await alice.post("/api/v1/devices", {
          headers: { Origin: origin },
          data: { name: "Test fountain", kind: "fountain", streamKey: "" },
        })
      ).status(),
    ).toBe(201);
    const bobEmail = await signInOwner(bob, "Test Home B");
    const bobKeys = await enroll(bob);
    expect(await (await bob.get("/api/v1/household")).json()).toMatchObject({
      name: "Test Home B",
      role: "owner",
    });
    expect((await (await bob.get("/api/v1/pets")).json()).pets).toEqual([]);
    expect(
      (
        await alice.put("/api/v1/recording-settings", {
          headers: { Origin: origin },
          data: { motionSensitivity: "low" },
        })
      ).status(),
    ).toBe(200);
    expect(
      (await (await alice.get("/api/v1/recording-settings")).json())
        .motionSensitivity,
    ).toBe("low");
    expect(
      (await (await bob.get("/api/v1/recording-settings")).json())
        .motionSensitivity,
    ).toBe("medium");
    expect(
      (
        await alice.put("/api/v1/recording-settings", {
          headers: { Origin: origin },
          data: { motionSensitivity: "invalid" },
        })
      ).status(),
    ).toBe(400);
    const saveRetention = (retentionDays: number) =>
      alice.put("/api/v1/recording-settings", {
        headers: { Origin: origin },
        data: { motionSensitivity: "low", retentionDays },
      });
    for (const invalid of [0, 1.5, 366])
      expect((await saveRetention(invalid)).status()).toBe(400);
    expect((await saveRetention(14)).ok()).toBe(true);
    expect(
      (await (await alice.get("/api/v1/recording-settings")).json())
        .retentionDays,
    ).toBe(14);
    expect(
      (await (await bob.get("/api/v1/recording-settings")).json())
        .retentionDays,
    ).toBe(30);
    const petPath = `/api/v1/pets/${pet.id}`;
    for (const [value, status] of [
      ["  White paws  ", 200],
      ["x".repeat(501), 400],
      ["", 200],
    ] as const) {
      expect(
        (
          await alice.patch(petPath, {
            headers: { Origin: origin },
            data: { identifyingFeatures: value },
          })
        ).status(),
      ).toBe(status);
      expect(
        (await (await alice.get(petPath)).json()).pet.identifyingFeatures,
      ).toBe(value === "" ? "" : "White paws");
    }
    const intakePath = petPath + "/intake";
    expect((await bob.get(intakePath)).status()).toBe(404);
    expect(
      (
        await bob.patch(intakePath, {
          headers: { Origin: origin },
          data: { manual: 42 },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await alice.patch(intakePath, {
          headers: { Origin: origin },
          data: { manual: 42 },
        })
      ).status(),
    ).toBe(200);
    const intake = await (await alice.get(intakePath)).json();
    expect(intake.target).toBe(42);
    expect(intake.days).toHaveLength(7);
    expect(
      intake.days.every((d: { low: number | null }) => d.low === null),
    ).toBe(true);
    expect(
      (
        await alice.patch(intakePath, {
          headers: { Origin: origin },
          data: { manual: -1 },
        })
      ).status(),
    ).toBe(400);

    expect(
      (
        await alice.patch(petPath, {
          headers: { Origin: origin },
          data: { sex: "female" },
        })
      ).status(),
    ).toBe(200);
    expect((await (await alice.get(petPath)).json()).pet.sex).toBe("female");
    expect(
      (
        await alice.patch(petPath, {
          headers: { Origin: origin },
          data: { sex: "invalid" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await alice.patch(petPath, {
          headers: { Origin: origin },
          data: { targetWeightKg: 3 },
        })
      ).status(),
    ).toBe(200);
    expect(
      (await (await alice.get(petPath)).json()).pet.targetWeightGrams,
    ).toBe(3000);
    expect(
      (
        await alice.patch(petPath, {
          headers: { Origin: origin },
          data: { targetWeightKg: -1 },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await bob.patch(petPath, {
          headers: { Origin: origin },
          data: { targetWeightKg: 4 },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await alice.patch(petPath, {
          headers: { Origin: origin },
          data: { targetWeightKg: null },
        })
      ).status(),
    ).toBe(200);
    expect(
      (await (await alice.get(petPath)).json()).pet.targetWeightGrams,
    ).toBeNull();
    const noteResponse = await alice.post(petPath + "/notes", {
      headers: { Origin: origin },
      data: { occurredOn: "2026-12-17", body: "General observation" },
    });
    expect(noteResponse.status()).toBe(201);
    const note = (await (await alice.get(petPath + "/notes")).json()).notes[0];
    const notePath = petPath + "/notes/" + note.id;
    expect(
      (
        await bob.patch(notePath, {
          headers: { Origin: origin },
          data: { occurredOn: "2026-12-17", source: "", body: "Wrong home" },
        })
      ).status(),
    ).toBe(404);
    expect(
      (await bob.delete(notePath, { headers: { Origin: origin } })).status(),
    ).toBe(404);
    expect(
      (
        await alice.patch(notePath, {
          headers: { Origin: origin },
          data: {
            occurredOn: "2026-12-17",
            source: "Observation",
            body: "Updated note",
          },
        })
      ).status(),
    ).toBe(200);
    expect(
      (await (await alice.get(petPath + "/notes")).json()).notes[0].body,
    ).toBe("Updated note");
    expect(
      (await alice.delete(notePath, { headers: { Origin: origin } })).status(),
    ).toBe(200);
    expect((await (await alice.get(petPath + "/notes")).json()).notes).toEqual(
      [],
    );
    const foodResponse = await createFoodDuringCleanup(alice);
    expect(foodResponse.status()).toBe(201);
    const food = await foodResponse.json();
    expect(food.calibrationId).toBeTruthy();
    {
      const foodPath = `/api/v1/foods/${food.foodId}`;
      expect((await bob.get(foodPath)).status()).toBe(404);
      expect(
        (
          await alice.patch(foodPath, { headers: { Origin: origin }, data: {} })
        ).status(),
      ).toBe(400);
      expect(
        (
          await bob.patch(foodPath, {
            headers: { Origin: origin },
            data: { flavour: "Wrong household" },
          })
        ).status(),
      ).toBe(404);
      expect(
        (
          await alice.patch(foodPath, {
            headers: { Origin: origin },
            data: {
              flavour: "Chicken",
              nutrition: {
                proteinPercent: 30,
                energyKcalPer100g: 350,
                sourceKind: "manual",
                reviewed: true,
              },
            },
          })
        ).status(),
      ).toBe(200);
      expect(
        (await (await alice.get(foodPath)).json()).food.nutrition,
      ).toMatchObject({
        proteinPercent: 30,
        energyKcalPer100g: 350,
        reviewed: true,
      });
      expect(
        (
          await alice.patch(foodPath, {
            headers: { Origin: origin },
            data: { nutrition: { proteinPercent: 130 } },
          })
        ).status(),
      ).toBe(400);
      expect(
        (
          await alice.patch(foodPath, {
            headers: { Origin: origin },
            data: { nutrition: { sourceUrl: "javascript:alert(1)" } },
          })
        ).status(),
      ).toBe(400);
      const packaging = await sharp({
        create: { width: 64, height: 64, channels: 3, background: "#ece8d9" },
      })
        .png()
        .toBuffer();
      const uploaded = await alice.post(foodPath + "/photos", {
        headers: { Origin: origin },
        multipart: {
          role: "label",
          photo: {
            name: "synthetic-label.png",
            mimeType: "image/png",
            buffer: packaging,
          },
        },
      });
      expect(uploaded.status()).toBe(201);
      const photoPath = foodPath + "/photos/" + (await uploaded.json()).id;
      expect((await bob.get(photoPath)).status()).toBe(404);
      expect(
        (await bob.delete(photoPath, { headers: { Origin: origin } })).status(),
      ).toBe(404);
      expect(await (await alice.get(photoPath + "?original=1")).body()).toEqual(
        packaging,
      );
      expect((await alice.get(photoPath)).headers()["content-type"]).toBe(
        "image/webp",
      );
      expect(
        (
          await alice.post(foodPath + "/photos", {
            headers: { Origin: origin },
            multipart: {
              role: "front",
              photo: {
                name: "bad.svg",
                mimeType: "image/svg+xml",
                buffer: Buffer.from(
                  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
                ),
              },
            },
          })
        ).status(),
      ).toBe(400);
      const cleanupDb = createClient({ url: "file:./data/test.db" });
      try {
        await cleanupDb.execute("PRAGMA busy_timeout=5000");
        const photoId = photoPath.split("/").at(-1)!;
        const metadata = (
          await cleanupDb.execute({
            sql: "SELECT filename,original_filename FROM food_photo WHERE id=?",
            args: [photoId],
          })
        ).rows[0];
        const directory = "./data/test-food-photos",
          oldMode = (await stat(directory)).mode & 0o777;
        try {
          if (process.getuid?.() !== 0) await chmod(directory, 0o500);
          expect(
            (
              await alice.delete(photoPath, { headers: { Origin: origin } })
            ).status(),
          ).toBe(200);
          expect((await alice.get(photoPath)).status()).toBe(404);
          if (process.getuid?.() !== 0)
            expect(
              Number(
                (
                  await cleanupDb.execute({
                    sql: "SELECT count(*) AS n FROM food_photo_cleanup WHERE id IN (?,?)",
                    args: ["preview:" + photoId, "original:" + photoId],
                  })
                ).rows[0].n,
              ),
            ).toBe(2);
        } finally {
          await chmod(directory, oldMode);
        }
        await expect
          .poll(async () =>
            Boolean(
              await stat(directory + "/" + metadata.filename).catch(() => null),
            ),
          )
          .toBe(false);
        await expect
          .poll(async () =>
            Boolean(
              await stat(directory + "/" + metadata.original_filename).catch(
                () => null,
              ),
            ),
          )
          .toBe(false);
        const disposable = randomUUID(),
          disposableFood = randomUUID(),
          disposablePhoto = randomUUID(),
          preview = disposablePhoto + ".webp",
          original = disposablePhoto + ".original.png",
          person = (await (await alice.get("/api/v1/profile")).json()).id;
        await writeFile(directory + "/" + preview, packaging);
        await writeFile(directory + "/" + original, packaging);
        await cleanupDb.batch(
          [
            {
              sql: "INSERT INTO organization(id,name,slug,created_at) VALUES(?,?,?,?)",
              args: [disposable, "Cleanup fixture", disposable, Date.now()],
            },
            {
              sql: "INSERT INTO food(id,household_id,name,created_at) VALUES(?,?,?,?)",
              args: [disposableFood, disposable, "Disposable food", Date.now()],
            },
            {
              sql: "INSERT INTO food_photo(id,household_id,food_id,role,filename,original_filename,original_mime,added_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
              args: [
                disposablePhoto,
                disposable,
                disposableFood,
                "front",
                preview,
                original,
                "image/png",
                person,
                Date.now(),
              ],
            },
          ],
          "write",
        );
        await cleanupDb.execute({
          sql: "DELETE FROM organization WHERE id=?",
          args: [disposable],
        });
        expect(
          Number(
            (
              await cleanupDb.execute({
                sql: "SELECT count(*) AS n FROM food_photo WHERE id=?",
                args: [disposablePhoto],
              })
            ).rows[0].n,
          ),
        ).toBe(0);
        await expect
          .poll(async () =>
            Boolean(await stat(directory + "/" + preview).catch(() => null)),
          )
          .toBe(false);
        await expect
          .poll(async () =>
            Boolean(await stat(directory + "/" + original).catch(() => null)),
          )
          .toBe(false);
      } finally {
        cleanupDb.close();
      }
      expect(
        (
          await alice.post(foodPath + "/extract", {
            headers: { Origin: origin },
          })
        ).status(),
      ).toBe(400);
    }

    const savedFoods = (await (await alice.get("/api/v1/foods")).json()).foods;
    expect(savedFoods).toHaveLength(1);
    expect(savedFoods[0].id).toBe(food.foodId);
    expect(savedFoods[0].calibrations).toHaveLength(1);
    expect(savedFoods[0].calibrations[0]).toMatchObject({
      id: food.calibrationId,
      sampleGrams: 30,
      samplePieces: 133,
    });
    expect((await (await bob.get("/api/v1/foods")).json()).foods).toEqual([]);
    expect(
      (
        await alice.post("/api/v1/foods", {
          headers: { Origin: origin },
          data: { name: "No sample yet" },
        })
      ).status(),
    ).toBe(201);
    expect(
      (
        await alice.post("/api/v1/foods", {
          headers: { Origin: origin },
          data: { name: "Invalid sample", sampleGrams: 10 },
        })
      ).status(),
    ).toBe(400);

    expect(
      (
        await alice.patch(petPath, {
          headers: { Origin: origin },
          data: { dateOfBirth: "2020-02-30" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await alice.patch(petPath, {
          headers: { Origin: origin },
          data: { dateOfBirth: "2020-02-29" },
        })
      ).status(),
    ).toBe(200);
    expect((await (await alice.get(petPath)).json()).pet.dateOfBirth).toBe(
      "2020-02-29",
    );
    expect(
      (
        await alice.post(petPath + "/weights", {
          headers: { Origin: origin },
          data: { kg: 22.5, measuredAt: "2026-01-01T12:00:00Z" },
        })
      ).status(),
    ).toBe(201);
    expect(
      (await (await alice.get(petPath + "/weights")).json()).weights[0].grams,
    ).toBe(22500);
    expect((await bob.get(petPath + "/weights")).status()).toBe(404);
    expect(
      (
        await alice.post(petPath + "/weights", {
          headers: { Origin: origin },
          data: { kg: 23.5, measuredAt: "2025-01-01T12:00:00Z" },
        })
      ).status(),
    ).toBe(201);
    expect(
      (await (await alice.get("/api/v1/pets")).json()).pets.find(
        (p: { id: string }) => p.id === pet.id,
      ).stats,
    ).toEqual({
      galleryCount: 0,
      taggedMomentCount: 0,
      latestWeightGrams: 22500,
    });
    expect(
      (
        await bob.post(petPath + "/references", { headers: { Origin: origin } })
      ).status(),
    ).toBe(404);
    expect(
      (
        await alice.post(petPath + "/references", {
          headers: { Origin: origin },
          multipart: {
            photo: {
              name: "bad.jpg",
              mimeType: "image/jpeg",
              buffer: Buffer.from("not a photo"),
            },
          },
        })
      ).status(),
    ).toBe(400);
    const uploaded = await alice.post(petPath + "/references", {
      headers: { Origin: origin },
      multipart: {
        photo: {
          name: "test.png",
          mimeType: "image/png",
          buffer: await sharp({
            create: { width: 4, height: 4, channels: 3, background: "#477b61" },
          })
            .png()
            .toBuffer(),
        },
      },
    });
    expect(uploaded.status(), await uploaded.text()).toBe(201);
    const photoPath = petPath + "/references/" + (await uploaded.json()).id;
    expect(
      (await (await alice.get("/api/v1/pets")).json()).pets.find(
        (p: { id: string }) => p.id === pet.id,
      ).stats.galleryCount,
    ).toBe(1);
    expect(
      (await (await bob.get("/api/v1/pets")).json()).pets.some(
        (p: { id: string }) => p.id === pet.id,
      ),
    ).toBe(false);
    expect((await alice.get(photoPath)).status()).toBe(200);
    expect((await bob.get(photoPath)).status()).toBe(404);
    expect(
      (await alice.delete(photoPath, { headers: { Origin: origin } })).status(),
    ).toBe(200);
    expect(
      (
        await bob.patch(`/api/v1/pets/${pet.id}`, {
          headers: { Origin: origin },
          data: { name: "Not authorized" },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await alice.post("/api/v1/pets", {
          headers: { Origin: "https://untrusted.example" },
          data: { name: "Blocked", species: "Cat" },
        })
      ).status(),
    ).toBe(403);
    const firstFactor = await fresh.post("/api/auth/sign-in/email", {
      headers: { Origin: origin },
      data: { email, password },
    });
    expect(firstFactor.status()).toBe(200);
    expect((await firstFactor.json()).twoFactorRedirect).toBe(true);
    expect((await fresh.get("/api/v1/pets")).status()).toBe(401);
    expect(
      (
        await fresh.post("/api/auth/two-factor/verify-backup-code", {
          headers: { Origin: origin },
          data: { code: keys.backupCodes[0] },
        })
      ).status(),
    ).toBe(200);
    expect((await fresh.get("/api/v1/pets")).status()).toBe(200);
    await checkProfileRemoval(alice, origin);
    for (const check of [
      checkProfileForms,
      checkAccessForms,
      checkMediaReview,
      checkDashboard,
    ]) {
      await test.step(check.name, async () => {
        const page = await browser.newPage({
          storageState: await alice.storageState(),
        });
        try {
          await check(page, origin);
        } finally {
          await page.close();
        }
      });
    }
    const editor = await browser.newPage({
      storageState: await alice.storageState(),
    });
    try {
      await editor.goto(origin + "/app/foods/" + food.foodId);
      const open = editor.getByRole("button", {
        name: "Calibrate food",
        exact: true,
      });
      const calibration = editor.getByRole("dialog", {
        name: "Calibrate food",
      });
      const weight = calibration.getByLabel("Actual weighed sample (g)");
      const count = calibration.getByLabel("Biscuits counted in this sample");
      await open.click();
      await expect(calibration.getByRole("combobox")).toHaveCount(0);
      await expect(weight).toHaveValue("30");
      await expect(count).toHaveValue("133");
      await count.fill("101");
      await calibration.getByText("Cancel").click();
      await open.click();
      await expect(count).toHaveValue("133");
      await weight.fill("25.5");
      await count.fill("118");
      await calibration.getByText("Save calibration").click();
      await expect(calibration).not.toBeVisible();
      await open.click();
      await expect(weight).toHaveValue("25.5");
      await expect(count).toHaveValue("118");
    } finally {
      await editor.close();
    }
    const switched = await browser.newContext({
      storageState: await alice.storageState(),
    });
    try {
      const page = await switched.newPage();
      await page.goto(origin + "/app/foods");
      await expect(
        page.getByRole("heading", { name: "Test biscuits", exact: true }),
      ).toBeVisible();
      await page.evaluate(() => {
        Object.defineProperty(window, "privateCacheProbe", { value: true });
      });
      await page.getByLabel("Your account", { exact: true }).click();
      await page
        .locator(".account-dropdown")
        .getByRole("button", { name: "Sign out", exact: true })
        .click();
      await page.waitForURL("**/login");
      await page.waitForLoadState("domcontentloaded");
      expect(
        await page.evaluate(() => Object.hasOwn(window, "privateCacheProbe")),
      ).toBe(false);
      await page.getByLabel("Email address", { exact: true }).fill(bobEmail);
      await page.getByLabel("Password", { exact: true }).fill(password);
      const signIn = async () => {
        const result = page.waitForResponse((r) =>
          r.url().endsWith("/sign-in/email"),
        );
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        return result;
      };
      // Local fixture owners sign in through the same throttled route as this
      // browser. Honour the provider's retry delay for the fourth sign-in.
      let login = await signIn();
      if (login.status() === 429) {
        const delay = Number(login.headers()["x-retry-after"]);
        expect(delay).toBeGreaterThanOrEqual(0);
        expect(delay).toBeLessThanOrEqual(10);
        await new Promise((resolve) => setTimeout(resolve, delay * 1000 + 250));
        login = await signIn();
      }
      expect(login.status()).toBe(200);
      await page
        .getByLabel("Authenticator code", { exact: true })
        .fill(totp(bobKeys.totpURI));
      await page
        .getByRole("button", { name: "Verify & continue", exact: true })
        .click();
      await page.waitForURL("**/app");
      await page.route("**/api/v1/foods", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 400));
        await route.continue();
      });
      await page
        .locator(".sidebar")
        .getByRole("link", { name: "Settings", exact: true })
        .click();
      await page.getByRole("link", { name: "Food", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Test biscuits", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByText("No foods yet.", { exact: false }),
      ).toBeVisible();
    } finally {
      await switched.close().catch(() => {});
    }
  } finally {
    await alice.dispose();
    await bob.dispose();
    await fresh.dispose();
  }
});
test("timeline switches ranges and hides panning for a full day", async ({
  page,
}) => {
  await page.goto("/demo");
  const controls = page.locator(".timeline-controls");
  const range = (name: string) =>
    controls.getByRole("button", { name, exact: true });
  await expect(range("Full day")).toHaveAttribute("aria-pressed", "true");
  await expect(range("Earlier")).toHaveCount(0);
  for (const label of ["6 hours", "1 hour", "15 min"]) {
    await range(label).click();
    await expect(range(label)).toHaveAttribute("aria-pressed", "true");
  }
  const window = controls.locator(".timeline-window span");
  const before = await window.textContent();
  await range("Earlier").click();
  await expect(window).not.toHaveText(before!);
  await range("Later").click();
  await expect(window).toHaveText(before!);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await controls.evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await range("Full day").click();
  await expect(range("Later")).toHaveCount(0);
});

test("the demo is labelled and TV controls accept keyboard focus", async ({
  page,
}) => {
  await page.goto("/demo/tv");
  await expect(
    page.getByText("You’re looking around a sample home.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Food", exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(":focus")).toHaveCount(1);
  await page.getByRole("button", { name: "Watch The breakfast nook" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("illustrated demo");
});

test("recordings keep household isolation and serve valid byte ranges", async ({
  playwright,
  browser,
}) => {
  // Respect the provider's default per-IP sign-up throttling between scenarios.
  await new Promise((resolve) => setTimeout(resolve, 11000));
  test.skip(
    !!process.env.TEST_BASE_URL,
    "Uses only the isolated local test database.",
  );
  const owner = await playwright.request.newContext({ baseURL: origin });
  const visitor = await playwright.request.newContext({ baseURL: origin });
  const sqlite = createClient({ url: "file:./data/test.db" });
  const deviceId = randomUUID(),
    filename = `${randomUUID()}.mp4`;
  const bytes = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
  const file = `./data/test-recordings/${filename}`;
  try {
    await sqlite.execute("PRAGMA busy_timeout=5000");
    await signInOwner(owner, "Media owner");
    await enroll(owner);
    await test.step("an expired invitation cannot register even with its original email", async () => {
      const email = `expired-${randomUUID()}@example.test`;
      const headers = { Origin: origin };
      const invite = await owner.post("/api/v1/family", {
        headers,
        data: { email, role: "viewer" },
      });
      expect(invite.status()).toBe(201);
      const { id } = await invite.json();
      await sqlite.execute({
        sql: "UPDATE invitation SET expires_at=? WHERE id=?",
        args: [Date.now() - 1000, id],
      });
      const denied = await visitor.post("/api/auth/sign-up/email", {
        headers: { ...headers, "x-niblie-invitation": id },
        data: { name: "Expired", email, password },
      });
      expect(denied.status()).toBe(403);
      expect(
        (
          await sqlite.execute({
            sql: "SELECT id FROM user WHERE email=?",
            args: [email],
          })
        ).rows,
      ).toHaveLength(0);
    });
    const home = await owner.get("/api/v1/household");
    const { id: householdId } = await home.json();
    await sqlite.execute({
      sql: "INSERT INTO device (id,household_id,name,kind,enabled,created_at) VALUES (?,?,?,?,?,?)",
      args: [deviceId, householdId, "Fixture camera", "camera", 1, Date.now()],
    });
    await mkdir("./data/test-recordings", { recursive: true });
    await writeFile(file, bytes);
    const metadata = {
      deviceId,
      filename,
      startedAt: new Date().toISOString(),
      durationSeconds: 5,
      source: "local-camera",
    };
    expect(
      (await owner.post("/api/bridge/recordings", { data: metadata })).status(),
    ).toBe(401);
    const ingest = await owner.post("/api/bridge/recordings", {
      headers: { Authorization: "Bearer isolated-test-only-bridge-token-2026" },
      data: metadata,
    });
    expect(ingest.status(), await ingest.text()).toBe(201);
    const { id } = await ingest.json();
    const shared = await owner.get(`/api/v1/recordings/${id}`);
    expect(shared.status()).toBe(200);
    const sharedData = await shared.json();
    expect(sharedData.shareUrl).toBe(`http://127.0.0.1:3001/moments/${id}`);
    expect(sharedData.recording).not.toHaveProperty("filename");
    const signedOut = await visitor.get(`/moments/${id}`, { maxRedirects: 0 });
    expect(signedOut.status()).toBe(307);
    expect(signedOut.headers().location).toBe(
      `/login?next=${encodeURIComponent(`/moments/${id}`)}`,
    );

    expect(
      (
        await owner.get(`/api/bridge/recording-settings?deviceId=${deviceId}`)
      ).status(),
    ).toBe(401);
    expect(
      (
        await owner.get(`/api/bridge/recording-settings?deviceId=${deviceId}`, {
          headers: {
            Authorization: "Bearer isolated-test-only-bridge-token-2026",
          },
        })
      ).status(),
    ).toBe(200);
    const frames = await owner.get(`/api/v1/recordings/${id}/frames`);
    expect(frames.status()).toBe(200);
    expect((await frames.json()).frames).toHaveLength(6);
    expect(
      (await owner.get(`/api/v1/recordings/${id}/frames?index=6`)).status(),
    ).toBe(400);

    const animal = await owner.post("/api/v1/pets", {
      headers: { Origin: origin },
      data: { name: "Fixture cat", species: "Cat" },
    });
    const petId = (await animal.json()).pet.id;
    const secondAnimal = await owner.post("/api/v1/pets", {
      headers: { Origin: origin },
      data: { name: "Second fixture cat", species: "Cat" },
    });
    const secondPetId = (await secondAnimal.json()).pet.id;
    expect(
      (
        await (
          await owner.get(
            `/api/v1/recordings?deviceId=${deviceId}&petId=unidentified`,
          )
        ).json()
      ).recordings,
    ).toHaveLength(1);
    const recognitionHeaders = {
      Authorization: "Bearer isolated-test-only-bridge-token-2026",
    };
    const recognitionPath = `/api/bridge/recognition?deviceId=${deviceId}`;
    expect((await owner.get(recognitionPath)).status()).toBe(401);
    expect((await visitor.get(recognitionPath)).status()).toBe(401);
    const references = async () => {
      const response = await owner.get(recognitionPath, {
        headers: recognitionHeaders,
      });
      expect(response.status()).toBe(200);
      return (await response.json()).references;
    };
    expect(await references()).toEqual([]);
    const galleryPath = `/api/v1/pets/${petId}/references`;
    const photo = await owner.post(galleryPath, {
      headers: { Origin: origin },
      multipart: {
        photo: {
          name: "reference.png",
          mimeType: "image/png",
          buffer: await sharp({
            create: {
              width: 64,
              height: 64,
              channels: 3,
              background: "#477b61",
            },
          })
            .png()
            .toBuffer(),
        },
      },
    });
    expect(photo.status()).toBe(201);
    const photoId = (await photo.json()).id;
    expect(await references()).toEqual([]);
    for (const approved of [true, false]) {
      const changed = await owner.patch(`${galleryPath}/${photoId}`, {
        headers: { Origin: origin },
        data: { approved },
      });
      expect(changed.status()).toBe(200);
      expect(await references()).toEqual(
        approved
          ? [expect.objectContaining({ id: photoId, petId, source: "gallery" })]
          : [],
      );
    }
    const suggestion = {
      deviceId,
      recordingId: id,
      recognition: {
        model: "rtdetr-v2-r18+pet-reid-small-v1",
        referenceVersion: "a".repeat(64),
        status: "matched",
        matches: [
          { petId, similarity: 0.8, margin: 0.15, support: 2, frames: 3 },
        ],
        referenceCount: 5,
        maxVisibleAnimals: 1,
        appearanceChecked: true,
        appearanceModel: "fixture-local-model",
        reason: "Consistent visual match across sampled frames",
      },
    };
    expect(
      (
        await owner.patch("/api/bridge/recognition", { data: suggestion })
      ).status(),
    ).toBe(401);
    expect(
      (
        await owner.patch("/api/bridge/recognition", {
          headers: recognitionHeaders,
          data: {
            ...suggestion,
            recognition: {
              ...suggestion.recognition,
              matches: [
                { ...suggestion.recognition.matches[0], petId: randomUUID() },
              ],
            },
          },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await owner.patch("/api/bridge/recognition", {
          headers: recognitionHeaders,
          data: suggestion,
        })
      ).status(),
    ).toBe(200);
    await test.step("one-tap skip requests fresh evidence and blocks an old worker", async () => {
      const skip = (target: string | null) =>
        owner.patch("/api/v1/recordings/" + id, {
          headers: { Origin: origin },
          data: {
            skip: true,
            target,
            expectedGuess: {
              version: suggestion.recognition.referenceVersion,
              petIds: [petId],
            },
          },
        });
      expect((await skip("wrong")).status()).toBe(409);
      expect(await (await skip(null)).json()).toEqual({
        saved: true,
        retry: true,
      });
      const after = (await (await owner.get("/api/v1/recordings/" + id)).json())
        .recording;
      expect(after.identityReviewedAt).toBeNull();
      expect(after.recognition.excludedPetIds).toBeUndefined();
      expect(after.recognition.trainingState).toBe("deferred");
      const rescore = (data: object) =>
        owner.patch("/api/bridge/recognition", {
          headers: recognitionHeaders,
          data,
        });
      expect((await rescore(suggestion)).status()).toBe(409);
      const improved = {
        ...suggestion,
        recoveryId: after.recognition.recoveryId,
        recognition: {
          ...suggestion.recognition,
          matches: [
            {
              ...suggestion.recognition.matches[0],
              preview: {
                phase: "start",
                frame: 2,
                box: [1, 1, 80, 90],
                detectionScore: 0.8,
              },
            },
          ],
        },
      };
      expect((await rescore(improved)).status()).toBe(200);
      expect((await rescore(improved)).status()).toBe(409);
      // Restore a legacy suggestion for the independent tests below.
      await sqlite.execute({
        sql: "UPDATE recording SET recognition=? WHERE id=?",
        args: [JSON.stringify(suggestion.recognition), id],
      });
    });
    const suggested = (
      await (await owner.get(`/api/v1/recordings/${id}`)).json()
    ).recording;
    expect(suggested.petIds).toEqual([]);
    expect(suggested.identityReviewedAt).toBeNull();
    expect(
      (await (await owner.get("/api/v1/pets")).json()).pets.find(
        (p: { id: string }) => p.id === petId,
      ).stats.taggedMomentCount,
    ).toBe(0);
    const lease = await owner.post(`/api/v1/recordings/${id}/claim`, {
      headers: { Origin: origin },
    });
    expect(await lease.json()).toMatchObject({ claimed: true });
    const foreign = await visitor.post(`/api/v1/recordings/${id}/claim`, {
      headers: { Origin: origin },
    });
    if (foreign.ok())
      expect(await foreign.json()).toMatchObject({ claimed: false });
    else expect([401, 403]).toContain(foreign.status());
    expect(suggested.recognition.matches[0].petId).toBe(petId);
    expect(
      (await (await owner.get(`/api/v1/recordings?petId=${petId}`)).json())
        .recordings,
    ).toHaveLength(0);
    expect(
      (
        await (
          await owner.get(
            `/api/v1/recordings?petId=${petId}&includeSuggested=1`,
          )
        ).json()
      ).recordings,
    ).toHaveLength(1);

    expect(
      (
        await (
          await owner.get(
            `/api/v1/recordings?deviceId=${deviceId}&petId=unidentified`,
          )
        ).json()
      ).recordings,
    ).toHaveLength(0);
    const revision = "a".repeat(64),
      olderRevision = "b".repeat(64);
    const pipeline = "c".repeat(64);
    const samePipelineQueue = async () =>
      (
        await (
          await owner.get(
            recognitionPath + `&revision=${revision}&pipeline=${pipeline}`,
            { headers: recognitionHeaders },
          )
        ).json()
      ).pending as { id: string }[];
    await test.step("the bridge rechecks old goat suggestions even when a review photo exists", async () => {
      const preview = {
        frame: 1,
        phase: "middle",
        box: [10, 20, 80, 90],
        detectionScore: 0.9,
      };
      const still = {
        ...suggestion.recognition,
        matches: [{ ...suggestion.recognition.matches[0], preview }],
      };
      const setGuess = (guess: object) =>
        sqlite.execute({
          sql: "UPDATE recording SET recognition=? WHERE id=?",
          args: [JSON.stringify(guess), id],
        });
      const setSpecies = (species: string) =>
        sqlite.execute({
          sql: "UPDATE pet SET species=? WHERE id=?",
          args: [species, petId],
        });
      const isPending = async () =>
        (await samePipelineQueue()).some((r) => r.id === id);
      try {
        await setGuess(still);
        expect(await isPending()).toBe(false);
        await setSpecies("Pygmy goat");
        expect(await isPending()).toBe(true);
        await setGuess({ ...still, pipelineVersion: pipeline });
        expect(await isPending()).toBe(false);
        await setGuess({ ...still, reason: "Remaining guesses await review." });
        expect(await isPending()).toBe(false);
      } finally {
        await setSpecies("Cat");
        await setGuess(suggestion.recognition);
      }
    });
    const reject = {
      headers: { Origin: origin },
      data: {
        rejectSuggestion: true,
        expectedGuess: { version: revision, petIds: [petId] },
      },
    };
    const reviewPath = `/api/v1/recordings/${id}`;
    await test.step("Undo restores either vote once and cannot replace later labels", async () => {
      const answer = async (data: object) => {
        const result = await owner.patch(reviewPath, {
          ...reject,
          data: { expectedGuess: reject.data.expectedGuess, ...data },
        });
        expect(result.status()).toBe(200);
        const { undo } = await result.json();
        expect(typeof undo).toBe("string");
        return { headers: reject.headers, data: { undo } };
      };
      for (const decision of [
        { petIds: [petId] },
        { rejectSuggestion: true, tryAnother: true },
      ]) {
        const reversal = await answer(decision);
        expect((await visitor.patch(reviewPath, reversal)).ok()).toBe(false);
        expect((await owner.patch(reviewPath, reversal)).status()).toBe(200);
        expect((await owner.patch(reviewPath, reversal)).status()).toBe(409);
      }
      const stale = await answer({ rejectSuggestion: true });
      await sqlite.execute({
        sql: "UPDATE recording SET recognition=? WHERE id=?",
        args: [JSON.stringify(suggestion.recognition), id],
      });
      expect((await owner.patch(reviewPath, stale)).status()).toBe(409);
    });
    await test.step("a second guess excludes a rejected identity and cannot race a stale worker", async () => {
      const askAgain = {
        ...reject,
        data: { ...reject.data, tryAnother: true },
      };
      expect((await owner.patch(reviewPath, askAgain)).status()).toBe(200);
      const pending = (
        await (
          await owner.get(recognitionPath + `&revision=${revision}`, {
            headers: recognitionHeaders,
          })
        ).json()
      ).pending;
      expect(
        pending.find((p: { id: string }) => p.id === id)?.recognition,
      ).toMatchObject({
        status: "uncertain",
        retryRequested: true,
        matches: [],
        excludedPetIds: [petId],
      });
      const resubmit = (recognition: object) =>
        owner.patch("/api/bridge/recognition", {
          headers: recognitionHeaders,
          data: { ...suggestion, recognition },
        });
      expect((await resubmit(suggestion.recognition)).status()).toBe(409);
      const excluded = { ...suggestion.recognition, excludedPetIds: [petId] };
      expect((await resubmit(excluded)).status()).toBe(409);
      const other = {
        ...excluded,
        matches: [{ ...suggestion.recognition.matches[0], petId: secondPetId }],
      };
      expect((await resubmit(other)).status()).toBe(200);
      expect((await owner.patch(reviewPath, askAgain)).status()).toBe(409);
      // Restore the starting guess to exercise older clients' dismissal below.
      await sqlite.execute({
        sql: "UPDATE recording SET recognition=? WHERE id=?",
        args: [JSON.stringify(suggestion.recognition), id],
      });
    });
    expect((await visitor.patch(reviewPath, reject)).status()).toBe(401);
    expect((await owner.patch(reviewPath, reject)).status()).toBe(200);
    expect((await owner.patch(reviewPath, reject)).status()).toBe(409);
    const dismissed = (await (await owner.get(reviewPath)).json()).recording;
    expect(dismissed.identityReviewedAt).toBeNull();
    expect(dismissed.recognition.matches).toEqual([]);
    for (const rev of [revision, olderRevision]) {
      const pending = (
        await (
          await owner.get(recognitionPath + `&revision=${rev}`, {
            headers: recognitionHeaders,
          })
        ).json()
      ).pending;
      expect(pending.some((r: { id: string }) => r.id === id)).toBe(
        rev !== revision,
      );
    }
    expect((await samePipelineQueue()).some((r) => r.id === id)).toBe(false);
    expect(
      (
        await owner.patch("/api/bridge/recognition", {
          headers: recognitionHeaders,
          data: suggestion,
        })
      ).status(),
    ).toBe(409);
    await test.step("dismissing one AI guess leaves the others unconfirmed", async () => {
      const matches = [
        suggestion.recognition.matches[0],
        { ...suggestion.recognition.matches[0], petId: secondPetId },
      ];
      const both = {
        ...suggestion,
        recognition: {
          ...suggestion.recognition,
          matches,
          referenceVersion: olderRevision,
        },
      };
      expect(
        (
          await owner.patch("/api/bridge/recognition", {
            headers: recognitionHeaders,
            data: both,
          })
        ).status(),
      ).toBe(200);
      const headers = { Origin: origin };
      const remove = {
        headers,
        data: {
          removePetId: petId,
          expectedGuess: {
            version: olderRevision,
            petIds: [petId, secondPetId],
          },
        },
      };
      expect(
        (
          await owner.patch(reviewPath, { headers, data: { petId: null } })
        ).status(),
      ).toBe(409);
      expect(
        (
          await owner.patch(reviewPath, {
            headers,
            data: { removePetId: petId },
          })
        ).status(),
      ).toBe(409);
      expect((await owner.patch(reviewPath, remove)).status()).toBe(200);
      expect((await owner.patch(reviewPath, remove)).status()).toBe(409);
      const updated = (await (await owner.get(reviewPath)).json()).recording;
      expect(updated).toMatchObject({
        petId: null,
        petIds: [],
        identityReviewedAt: null,
        recognition: { status: "matched", matches: [matches[1]] },
      });
      expect(await references()).toEqual([]);
      expect(
        (
          await owner.patch("/api/bridge/recognition", {
            headers: recognitionHeaders,
            data: both,
          })
        ).status(),
      ).toBe(409);
      const last = {
        removePetId: secondPetId,
        expectedGuess: { version: olderRevision, petIds: [secondPetId] },
      };
      expect(
        (await owner.patch(reviewPath, { headers, data: last })).status(),
      ).toBe(200);
      expect(
        (await (await owner.get(reviewPath)).json()).recording,
      ).toMatchObject({
        identityReviewedAt: null,
        recognition: {
          status: "uncertain",
          matches: [],
          referenceVersion: olderRevision,
        },
      });
    });
    await test.step("processing upgrades retry uncertain animal sightings, skipping empty scenes", async () => {
      // Both names were explicitly removed in the previous step. A later
      // pipeline still has to preserve those decisions.
      const rejected = (await (await owner.get(reviewPath)).json()).recording
        .recognition.excludedPetIds;
      expect(rejected).toEqual([petId, secondPetId]);
      const uncertain = {
        ...suggestion,
        recognition: {
          ...suggestion.recognition,
          excludedPetIds: rejected,
          status: "uncertain",
          matches: [],
          reason: "Insufficient evidence",
          presenceVerified: true,
        },
      };
      for (const [maxVisibleAnimals, presenceVerified, eligible] of [
        [0, true, false],
        [1, false, false],
        [1, true, true],
      ] as const) {
        const data = {
          ...uncertain,
          recognition: {
            ...uncertain.recognition,
            maxVisibleAnimals,
            presenceVerified,
          },
        };
        expect(
          (
            await owner.patch("/api/bridge/recognition", {
              headers: recognitionHeaders,
              data,
            })
          ).status(),
        ).toBe(200);
        expect((await samePipelineQueue()).some((r) => r.id === id)).toBe(
          eligible,
        );
      }
      const data = {
        ...uncertain,
        recognition: { ...uncertain.recognition, pipelineVersion: pipeline },
      };
      expect(
        (
          await owner.patch("/api/bridge/recognition", {
            headers: recognitionHeaders,
            data,
          })
        ).status(),
      ).toBe(200);
      expect((await samePipelineQueue()).some((r) => r.id === id)).toBe(false);
    });
    await sqlite.execute({
      sql: "UPDATE recording SET recognition=? WHERE id=?",
      args: [
        JSON.stringify({
          ...suggestion.recognition,
          referenceVersion: olderRevision,
        }),
        id,
      ],
    });
    await sqlite.batch(
      Array.from({ length: 1001 }, (_, i) => ({
        sql: "INSERT INTO recording(id,household_id,device_id,filename,started_at,duration_seconds,source,recognition) VALUES(?,?,?,?,?,?,?,?)",
        args: [
          randomUUID(),
          householdId,
          deviceId,
          filename,
          Date.now() + i + 1,
          5,
          "animal-camera",
          JSON.stringify({
            referenceVersion: revision,
            status: "uncertain",
            matches: [],
          }),
        ],
      })),
      "write",
    );
    const dayPath = `/api/v1/day?date=${metadata.startedAt.slice(0, 10)}&timeZone=UTC`;
    const day = await (await owner.get(dayPath)).json();
    expect(day.recordings).toContainEqual(
      expect.objectContaining({ id, deviceId }),
    );
    expect(day.devices).toEqual([
      {
        id: deviceId,
        name: "Fixture camera",
        location: null,
        kind: "camera",
        enabled: true,
      },
    ]);
    expect(day.recordings[0]).not.toHaveProperty("filename");
    const forDevice = dayPath + "&deviceId=" + encodeURIComponent(deviceId);
    const deviceDay = await (await owner.get(forDevice)).json();
    expect(deviceDay.devices).toEqual(day.devices);
    expect(deviceDay.recordings).toHaveLength(day.recordings.length);
    expect(deviceDay.recordings).toContainEqual(
      expect.objectContaining({ id, deviceId }),
    );
    expect((await visitor.get(forDevice)).status()).toBe(401);
    expect(
      await (await owner.get(dayPath + "&deviceId=other")).json(),
    ).toMatchObject({
      devices: [],
      recordings: [],
      feeds: [],
    });
    expect((await owner.get(dayPath + "&deviceId=")).status()).toBe(400);
    const timeline = `/api/v1/recordings?deviceId=${deviceId}&includeDay=1`;
    try {
      expect(
        (await (await owner.get(timeline)).json()).recordings,
      ).toHaveLength(1002);
      expect((await visitor.get(timeline)).status()).toBe(401);
      const pending = (
        await (
          await owner.get(recognitionPath + `&revision=${revision}`, {
            headers: recognitionHeaders,
          })
        ).json()
      ).pending;
      expect(pending.map((r: { id: string }) => r.id)).toEqual([id]);
      expect(
        (
          await (
            await owner.get(recognitionPath + `&recordingId=${id}`, {
              headers: recognitionHeaders,
            })
          ).json()
        ).pending.map((r: { id: string }) => r.id),
      ).toEqual([id]);
    } finally {
      await sqlite.execute({
        sql: "DELETE FROM recording WHERE device_id=? AND id<>?",
        args: [deviceId, id],
      });
    }
    await sqlite.execute({
      sql: "UPDATE recording SET pet_id=?,pet_ids=? WHERE id=?",
      args: [secondPetId, JSON.stringify([secondPetId]), id],
    });
    expect(
      (
        await owner.patch("/api/bridge/recognition", {
          headers: recognitionHeaders,
          data: suggestion,
        })
      ).status(),
    ).toBe(409);
    expect(
      (await (await owner.get(`/api/v1/recordings?petId=${petId}`)).json())
        .recordings,
    ).toHaveLength(0);
    expect(
      (
        await (
          await owner.get(`/api/v1/recordings?petId=${secondPetId}`)
        ).json()
      ).recordings,
    ).toHaveLength(1);
    await sqlite.execute({
      sql: "UPDATE recording SET pet_id=NULL,pet_ids='[]' WHERE id=?",
      args: [id],
    });
    expect(
      (
        await owner.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { petId },
        })
      ).status(),
    ).toBe(200);
    expect(
      (await (await owner.get(`/api/v1/recordings?petId=${petId}`)).json())
        .recordings,
    ).toHaveLength(1);
    expect(
      (await (await owner.get("/api/v1/recordings?petId=unidentified")).json())
        .recordings,
    ).toHaveLength(0);
    expect(
      (
        await owner.patch("/api/bridge/recognition", {
          headers: recognitionHeaders,
          data: suggestion,
        })
      ).status(),
    ).toBe(409);
    expect(await references()).toEqual([
      expect.objectContaining({ id, petId, source: "confirmed-moment" }),
    ]);
    expect(
      (
        await owner.patch(reviewPath, {
          headers: { Origin: origin },
          data: { petIds: [secondPetId] },
        })
      ).status(),
    ).toBe(200);
    expect(await references()).toEqual([
      expect.objectContaining({
        id,
        petId: secondPetId,
        source: "confirmed-moment",
      }),
    ]);
    expect(
      (
        await owner.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { petIds: [petId, secondPetId] },
        })
      ).status(),
    ).toBe(200);
    expect(await references()).toEqual([]);
    const multiAnimal = (
      await (await owner.get(`/api/v1/recordings?petId=${secondPetId}`)).json()
    ).recordings;
    expect(multiAnimal).toHaveLength(1);
    expect(multiAnimal[0].petIds).toEqual([petId, secondPetId]);
    // A shared sighting must use a single recording across both groups,
    // including after an uncached day temporarily unmounts the timeline.
    await test.step("shared moment and camera selection survive day navigation", async () => {
      const page = await browser.newPage({
        storageState: await owner.storageState(),
      });
      try {
        await page.goto(origin + "/app");
        const timeline = page.getByRole("region", {
          name: "Activity timeline",
        });
        const selected = timeline.locator(
          '[data-timeline-marker][aria-pressed="true"]',
        );
        const cameras = timeline.getByRole("button", {
          name: "Devices",
          exact: true,
        });
        const dayPicker = page.getByLabel("Choose day");
        const localDay = calendarDay(metadata.startedAt, "Europe/London");
        await dayPicker.fill(localDay);
        await expect(selected).toHaveCount(2);
        await expect(timeline.getByText("Spotted together")).toBeVisible();
        await cameras.click();
        await expect(selected).toHaveCount(1);
        await expect(
          timeline.getByRole("group", { name: "Fixture camera" }),
        ).toContainText("1 moment");
        await page.getByRole("button", { name: "Previous day" }).click();
        await expect(
          timeline.getByText("No saved moments in this period."),
        ).toBeVisible();
        await expect(cameras).toHaveAttribute("aria-pressed", "true");
        await page.getByRole("button", { name: "Next day" }).click();
        await expect(dayPicker).toHaveValue(localDay);
        await expect(selected).toHaveCount(1);
        await expect(timeline.locator("time[datetime]")).toHaveAttribute(
          "datetime",
          metadata.startedAt,
        );
      } finally {
        await page.close();
      }
    });
    await test.step("selecting five grouped sightings gives five choices and opens the chosen clip", async () => {
      const page = await browser.newPage({
        storageState: await owner.storageState(),
        viewport: { width: 1440, height: 920 },
      });
      try {
        const date = calendarDay(metadata.startedAt, "Europe/London");
        // Keep the real fixture in the middle and a sixth moment outside
        // the group. No extra files or stored recording rows are necessary.
        const ids = [
          randomUUID(),
          randomUUID(),
          id,
          randomUUID(),
          randomUUID(),
          randomUUID(),
        ];
        await page.route("**/api/v1/day?**", async (route) => {
          const response = await route.fetch();
          const day = await response.json();
          if (day.date !== date) return route.fulfill({ response });
          const original = day.recordings.find(
            (r: { id: string }) => r.id === id,
          );
          expect(original).toBeTruthy();
          const noon = Date.parse(date + "T12:00:00Z");
          const recordings = ids
            .map((clipId, i) => ({
              ...original,
              id: clipId,
              startedAt: new Date(
                noon + (i === 5 ? 4 * 3600000 : i * 10000),
              ).toISOString(),
            }))
            .reverse();
          await route.fulfill({ response, json: { ...day, recordings } });
        });
        await page.goto(origin + "/app");
        await page.getByLabel("Choose day").fill(date);
        const timeline = page.getByRole("region", {
          name: "Activity timeline",
        });
        const lane = timeline.getByRole("group", {
          name: "Second fixture cat",
          exact: true,
        });
        await lane.getByRole("button", { name: /5 grouped moments/ }).click();
        const strip = timeline.getByRole("group", {
          name: "Grouped moments for Second fixture cat",
        });
        const tiles = strip.getByRole("button", { name: /Play moment at/ });
        await expect(tiles).toHaveCount(5);
        await expect(tiles.nth(2)).toHaveAccessibleName(/3 of 5/);
        await tiles.nth(1).focus();
        await page.keyboard.press("ArrowRight");
        await expect(tiles.nth(2)).toBeFocused();
        await expect(tiles.nth(2)).toHaveAttribute("aria-current", "true");
        await page.keyboard.press("Enter");
        const player = page.getByRole("dialog", { name: "A little moment" });
        await expect(player).toBeVisible();
        await expect(player.locator("video")).toHaveAttribute(
          "src",
          "/api/v1/recordings/" + id + "/media",
        );
        await page.keyboard.press("Escape");
        await expect(player).toHaveCount(0);
        await expect(tiles).toHaveCount(5);
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(tiles.nth(4)).toBeVisible();
        await expect
          .poll(() =>
            timeline.evaluate((el) => el.scrollWidth - el.clientWidth),
          )
          .toBeLessThanOrEqual(1);
        await strip.getByRole("button", { name: "All moments" }).click();
        await expect(strip).toHaveCount(0);
        await expect(timeline.locator("time[datetime]")).toHaveAttribute(
          "datetime",
          date + "T12:00:20.000Z",
        );
        await expect(timeline.getByText(/^\d+\s*\/\s*\d+$/)).toHaveCount(0);
      } finally {
        await page.close();
      }
    });
    const cards = (await (await owner.get("/api/v1/pets")).json()).pets;
    expect(
      cards.find((p: { id: string }) => p.id === petId).stats.taggedMomentCount,
    ).toBe(1);
    expect(
      cards.find((p: { id: string }) => p.id === secondPetId).stats
        .taggedMomentCount,
    ).toBe(1);
    await test.step("a pet profile can remove only its own label from a shared clip", async () => {
      const headers = { Origin: origin };
      const remove = { headers, data: { removePetId: petId } };
      expect(
        (
          await owner.patch(reviewPath, { headers, data: { petId: null } })
        ).status(),
      ).toBe(409);
      expect(
        (
          await owner.patch(reviewPath, {
            headers,
            data: { removePetId: randomUUID() },
          })
        ).status(),
      ).toBe(409);
      expect(
        (
          await owner.patch(reviewPath, {
            headers,
            data: { removePetId: petId, petIds: [] },
          })
        ).status(),
      ).toBe(400);
      expect((await owner.patch(reviewPath, remove)).status()).toBe(200);
      expect((await owner.patch(reviewPath, remove)).status()).toBe(409);
      expect(
        (await (await owner.get(reviewPath)).json()).recording,
      ).toMatchObject({
        petId: secondPetId,
        petIds: [secondPetId],
        animalReview: "animals",
      });
      expect(
        (await (await owner.get(`/api/v1/recordings?petId=${petId}`)).json())
          .recordings,
      ).toHaveLength(0);
      expect(
        (
          await owner.patch(reviewPath, {
            headers,
            data: { removePetId: secondPetId },
          })
        ).status(),
      ).toBe(200);
      const cleared = (await (await owner.get(reviewPath)).json()).recording;
      expect(cleared).toMatchObject({
        petId: null,
        petIds: [],
        animalReview: "unidentified",
      });
      expect(cleared.identityReviewedAt).not.toBeNull();
      expect(await references()).toEqual([]);
    });
    expect(
      (
        await owner.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { noAnimals: true },
        })
      ).status(),
    ).toBe(200);
    const noAnimals = (
      await (await owner.get("/api/v1/recordings?petId=no-animals")).json()
    ).recordings;
    expect(noAnimals).toHaveLength(1);
    expect(noAnimals[0]).toMatchObject({
      petId: null,
      petIds: [],
      animalReview: "none",
    });
    expect(
      (await (await owner.get("/api/v1/recordings?petId=unidentified")).json())
        .recordings,
    ).toHaveLength(0);
    expect((await owner.get(`/api/v1/recordings/${id}/media`)).status()).toBe(
      200,
    );
    expect(
      (
        await owner.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { noAnimals: true, petIds: [petId] },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await owner.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { petIds: [petId, secondPetId] },
        })
      ).status(),
    ).toBe(200);

    expect(
      (
        await owner.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { petIds: [petId, randomUUID()] },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await owner.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { petId: randomUUID() },
        })
      ).status(),
    ).toBe(404);
    const path = `/api/v1/recordings/${id}/media`;
    expect((await visitor.get(path)).status()).toBe(401);
    await signInOwner(visitor, "Other home");
    await enroll(visitor);
    expect(
      (await (await visitor.get(timeline)).json()).recordings,
    ).toHaveLength(0);
    expect(await (await visitor.get(dayPath)).json()).toMatchObject({
      recordings: [],
      pets: [],
      devices: [],
    });
    expect((await visitor.get(path)).status()).toBe(404);
    for (const file of [
      "index.m3u8",
      "playlist.m3u8?session=unknown",
      "segment.ts?session=unknown&n=1",
    ]) {
      expect(
        (
          await visitor.get(`/api/v1/devices/${deviceId}/live/${file}`)
        ).status(),
      ).toBe(404);
    }
    expect(
      (await visitor.get(`/api/v1/recordings/${id}/frames`)).status(),
    ).toBe(404);
    expect((await visitor.get(`/api/v1/pets/${petId}/summary`)).status()).toBe(
      404,
    );
    const summary = await owner.get(`/api/v1/pets/${petId}/summary`);
    expect(summary.status()).toBe(200);
    expect(await summary.json()).toMatchObject({
      summary: expect.any(String),
      health: expect.any(String),
      nutrition: expect.any(String),
    });
    expect(
      (
        await visitor.patch(reviewPath, {
          headers: reject.headers,
          data: { keep: true },
        })
      ).status(),
    ).toBe(404);
    expect((await visitor.patch(reviewPath, reject)).status()).toBe(404);
    expect((await visitor.get(`/api/v1/recordings/${id}`)).status()).toBe(404);
    expect(
      (await visitor.get(`/api/v1/devices/${deviceId}/food`)).status(),
    ).toBe(404);
    const foodResult = await owner.post("/api/v1/foods", {
      headers: { Origin: origin },
      data: { name: "Fixture food", sampleGrams: 20, samplePieces: 88 },
    });
    const food = await foodResult.json();
    const foodPath = `/api/v1/devices/${deviceId}/food`;
    expect(
      (
        await visitor.put(foodPath, {
          headers: { Origin: origin },
          data: { foodId: food.foodId, calibrationId: food.calibrationId },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await owner.put(foodPath, {
          headers: { Origin: origin },
          data: { foodId: food.foodId, calibrationId: food.calibrationId },
        })
      ).status(),
    ).toBe(200);
    expect(
      (await (await owner.get(foodPath)).json()).assignments[0],
    ).toMatchObject({
      foodId: food.foodId,
      calibrationId: food.calibrationId,
      endsAt: null,
    });
    expect(
      (
        await owner.put(foodPath, {
          headers: { Origin: origin },
          data: { foodId: food.foodId, calibrationId: randomUUID() },
        })
      ).status(),
    ).toBe(404);
    const calibrationPath = foodPath + "/calibration",
      sample = { foodId: food.foodId, portionCount: 1, portionPieces: 48 };
    expect(
      (
        await visitor.post(calibrationPath, {
          headers: { Origin: origin },
          data: sample,
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await owner.post(calibrationPath, {
          headers: { Origin: origin },
          data: { foodId: food.foodId, portionCount: 1 },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await owner.post(calibrationPath, {
          headers: { Origin: origin },
          data: sample,
        })
      ).status(),
    ).toBe(201);
    const calibrated = await (await owner.get(foodPath)).json();
    expect(calibrated.portionCalibrations[0]).toMatchObject({
      samplePortions: 1,
      samplePieces: 48,
      sampleMilligrams: null,
    });
    expect(
      calibrated.assignments.find((a: { endsAt: string | null }) => !a.endsAt)
        .portionCalibrationId,
    ).toBe(calibrated.portionCalibrations[0].id);
    expect(
      (
        await owner.put(foodPath, {
          headers: { Origin: origin },
          data: { foodId: null, calibrationId: null },
        })
      ).status(),
    ).toBe(200);
    const history = (await (await owner.get(foodPath)).json()).assignments;
    expect(history).toHaveLength(2);
    expect(history[0].endsAt).not.toBeNull();
    expect(
      (
        await owner.put(foodPath, {
          headers: { Origin: origin },
          data: { foodId: food.foodId, calibrationId: food.calibrationId },
        })
      ).status(),
    ).toBe(200);
    const restoredFood = await (await owner.get(foodPath)).json();
    expect(
      restoredFood.assignments.find((a: { endsAt: string | null }) => !a.endsAt)
        .portionCalibrationId,
    ).toBe(calibrated.portionCalibrations[0].id);

    expect(
      (
        await visitor.patch(reviewPath, {
          headers: { Origin: origin },
          data: { removePetId: petId },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await visitor.patch(`/api/v1/devices/${deviceId}`, {
          headers: { Origin: origin },
          data: { name: "Wrong household", location: "Other" },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await owner.patch(`/api/v1/devices/${deviceId}`, {
          headers: { Origin: origin },
          data: {
            name: "Fixture camera",
            location: "Test room",
            dispense: true,
          },
        })
      ).status(),
    ).toBe(400);

    expect(
      (
        await visitor.patch(`/api/v1/recordings/${id}`, {
          headers: { Origin: origin },
          data: { petId: null },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await (
          await visitor.get(
            `/api/v1/recordings?deviceId=${deviceId}&petId=${petId}`,
          )
        ).json()
      ).recordings,
    ).toHaveLength(0);
    expect(
      (
        await (await visitor.get("/api/v1/activity?days=7")).json()
      ).points.every((p: { clips: number }) => p.clips === 0),
    ).toBe(true);
    expect(
      (await (await owner.get("/api/v1/activity?days=7")).json()).points.reduce(
        (n: number, p: { clips: number }) => n + p.clips,
        0,
      ),
    ).toBe(1);
    const range = await owner.get(path, { headers: { Range: "bytes=0-31" } });
    expect(range.status()).toBe(206);
    expect(range.headers()["content-range"]).toBe("bytes 0-31/256");
    expect(await range.body()).toEqual(bytes.subarray(0, 32));
    const suffix = await owner.get(path, { headers: { Range: "bytes=-16" } });
    expect(suffix.status()).toBe(206);
    expect(await suffix.body()).toEqual(bytes.subarray(240));
    for (const value of [
      "bytes=256-",
      "bytes=-0",
      "bytes=7-3",
      "bytes=0-1,3-4",
      "garbage",
    ])
      expect(
        (await owner.get(path, { headers: { Range: value } })).status(),
      ).toBe(416);
    await checkActivityNotifications(
      owner,
      visitor,
      sqlite,
      origin,
      householdId,
    );
    await checkHomeAssistant(
      owner,
      visitor,
      sqlite,
      origin,
      householdId,
      browser,
    );
    await rm(file);
    expect((await owner.get(path)).status()).toBe(404);
  } finally {
    await rm(file, { force: true });
    sqlite.close();
    await owner.dispose();
    await visitor.dispose();
  }
});

test("a cancelled link stops working and a new invitee sets up their own two-factor code", async ({
  playwright,
  browser,
}) => {
  test.skip(
    !!process.env.TEST_BASE_URL,
    "Only create invitations in the isolated database with email disabled.",
  );
  test.setTimeout(60000);
  // Allow the previous scenario’s two-factor verification window to expire.
  await new Promise((resolve) => setTimeout(resolve, 11000));

  const owner = await playwright.request.newContext({ baseURL: origin });
  const other = await playwright.request.newContext({ baseURL: origin });
  const mobile = {
    viewport: { width: 320, height: 740 },
    isMobile: true,
    hasTouch: true,
  };
  const phone = await browser.newPage(mobile);
  try {
    for (const client of [owner, other]) {
      await signInOwner(
        client,
        client === owner ? "Family home" : "Other home",
      );
      await enroll(client);
    }
    const { id } = await (await owner.get("/api/v1/household")).json();
    const settings = await browser.newPage({
      ...mobile,
      storageState: await owner.storageState(),
    });
    try {
      await checkInvitation(phone, settings, owner, other, origin, totp, id);
    } finally {
      await settings.close();
    }
  } finally {
    await phone.close();
    await owner.dispose();
    await other.dispose();
  }
});

test("PLAF103 manual feeds require a fresh review and never replay a motor command", async ({
  playwright,
  browser,
}) => {
  test.skip(
    !!process.env.TEST_BASE_URL,
    "Use the isolated database and a loopback Home Assistant fixture.",
  );
  test.setTimeout(150000);
  const owner = await playwright.request.newContext({ baseURL: origin });
  const visitor = await playwright.request.newContext({ baseURL: origin });
  try {
    for (const client of [owner, visitor]) {
      await signInOwner(
        client,
        client === owner ? "Fixture Farm" : "Second fixture home",
      );
      await enroll(client);
    }
    await checkLocalFeeder(owner, visitor, origin, browser);
  } finally {
    await owner.dispose();
    await visitor.dispose();
  }
});
