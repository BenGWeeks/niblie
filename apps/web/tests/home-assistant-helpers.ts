import { createServer } from "node:http";
import { once } from "node:events";
import { expect, type APIRequestContext, type Browser } from "@playwright/test";
import type { Client } from "@libsql/client";
import sharp from "sharp";
export async function checkHomeAssistant(
  owner: APIRequestContext,
  visitor: APIRequestContext,
  sqlite: Client,
  origin: string,
  householdId: string,
  browser: Browser,
) {
  const token = "synthetic-long-lived-token-for-isolated-tests",
    image = await sharp({
      create: { width: 32, height: 20, channels: 3, background: "#346550" },
    })
      .png()
      .toBuffer();
  const battery = {
    entity_id: "sensor.auxiliary_power",
    state: "64",
    attributes: { device_class: "battery", unit_of_measurement: "%" },
    last_reported: "2026-01-15T12:34:00Z",
  };
  let replay: { category: string; at: number } | undefined;
  let motionAt = 0;
  const server = createServer(async (request, response) => {
    if (request.headers.authorization !== "Bearer " + token) {
      response.writeHead(401);
      response.end();
      return;
    }
    if (request.url === "/api/template" && request.method === "POST") {
      response.setHeader("Content-Type", "application/json");
      let template = "";
      for await (const chunk of request) template += chunk;
      if (template.includes("set cam = 'camera.fixture'")) {
        response.end(
          JSON.stringify({
            sensors: ["binary_sensor.unusual_person"],
            recorded: !!replay,
            latest: replay ? "opaque-private-1" : null,
            status: replay ? "ready" : null,
            category: replay?.category,
            activity: replay ? [new Date(replay.at).toISOString()] : [],
          }),
        );
        return;
      }
      response.end(
        JSON.stringify({
          areas: ["Porch", "Kitchen"],
          cameras: { "camera.fixture": "Porch", "camera.mains": "Kitchen" },
          batteries: { "camera.fixture": battery.entity_id },
        }),
      );
    } else if (request.url?.startsWith("/api/history/period/")) {
      response.setHeader("Content-Type", "application/json");
      response.end(
        JSON.stringify([
          [
            {
              entity_id: "binary_sensor.unusual_person",
              state: "on",
              last_changed: new Date(motionAt).toISOString(),
            },
          ],
        ]),
      );
    } else if (request.url === "/api/camera_proxy_stream/camera.fixture") {
      response.setHeader(
        "Content-Type",
        "multipart/x-mixed-replace; boundary=test",
      );
      response.end("--test--");
    } else if (request.url === "/api/states") {
      response.setHeader("Content-Type", "application/json");
      response.end(
        JSON.stringify([
          {
            entity_id: "camera.fixture",
            state: "idle",
            attributes: {
              friendly_name: "Fixture HA camera",
              area_name: "Test room",
              access_token: "must-not-leave-server",
            },
          },
          {
            entity_id: "camera.mains",
            state: "idle",
            attributes: { friendly_name: "Fixture HA camera" },
          },
          battery,
          { entity_id: "sensor.temperature", state: "20", attributes: {} },
        ]),
      );
    } else if (request.url === "/api/camera_proxy/camera.fixture") {
      response.setHeader("Content-Type", "image/png");
      response.end(image);
    } else {
      response.writeHead(404);
      response.end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Fixture server unavailable");
  const path = "/api/v1/integrations/home-assistant",
    headers = { Origin: origin };
  try {
    expect(
      (
        await owner.put(path, {
          headers,
          data: { url: `http://127.0.0.1:${address.port}`, token },
        })
      ).status(),
    ).toBe(200);
    const status = await (await owner.get(path)).json();
    expect(status.connected).toBe(true);
    expect(status).not.toHaveProperty("token");
    expect(status).not.toHaveProperty("encryptedToken");
    const stored = (
      await sqlite.execute({
        sql: "SELECT encrypted_token FROM home_assistant_connection WHERE household_id=?",
        args: [householdId],
      })
    ).rows[0].encrypted_token;
    expect(String(stored)).toMatch(/^v1:/);
    expect(String(stored)).not.toContain(token);
    const directory = async () => (await owner.get(path + "/cameras")).json();
    const listed = await directory();
    expect(listed.areas).toEqual(["Kitchen", "Porch"]);
    // Two identically named cameras, but only one has a battery sensor.
    expect(listed.cameras).toEqual([
      {
        entityId: "camera.fixture",
        recordedPreview: false,
        name: "Fixture HA camera",
        state: "idle",
        location: "Porch",
        battery: { percent: 64, reportedAt: "2026-01-15T12:34:00.000Z" },
      },
      {
        entityId: "camera.mains",
        recordedPreview: false,
        name: "Fixture HA camera",
        state: "idle",
        location: "Kitchen",
      },
    ]);
    expect(JSON.stringify(listed)).not.toContain("must-not-leave-server");
    expect(JSON.stringify(listed)).not.toContain(battery.entity_id);
    for (const state of [
      "unknown",
      "unavailable",
      "",
      "-1",
      "101",
      "13 volts",
    ]) {
      battery.state = state;
      expect((await directory()).cameras[0].battery).toEqual({
        percent: null,
        reportedAt: null,
      });
    }
    battery.state = "0";
    expect((await directory()).cameras[0].battery.percent).toBe(0);
    battery.attributes.unit_of_measurement = "V";
    expect((await directory()).cameras[0]).not.toHaveProperty("battery");
    battery.attributes.unit_of_measurement = "%";
    battery.state = "64";
    expect((await visitor.get(path + "/cameras")).status()).toBe(409);
    const saved = await owner.post("/api/v1/devices", {
      headers,
      data: {
        name: "HA fixture",
        kind: "camera",
        homeAssistantEntityId: "camera.fixture",
      },
    });
    expect(saved.status(), await saved.text()).toBe(201);
    const { device } = await saved.json();
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      storageState: await owner.storageState(),
    });
    try {
      await page.goto(origin + "/app/devices");
      const reading = page.locator(".camera-battery");
      await expect(reading).toContainText("Battery 64%");
      await expect(reading.locator("time")).toHaveAttribute(
        "datetime",
        "2026-01-15T12:34:00.000Z",
      );
      await page
        .getByRole("button", { name: "Add a device", exact: true })
        .first()
        .click();
      await page
        .getByRole("combobox", { name: "Connection", exact: true })
        .selectOption("home-assistant");
      const picker = page.getByRole("combobox", {
        name: "Home Assistant camera",
        exact: true,
      });
      const preview = page.locator("form .camera-battery");
      await picker.selectOption("camera.fixture");
      await expect(preview).toContainText("Battery 64%");
      await picker.selectOption("camera.mains");
      await expect(preview).toHaveCount(0);
      await expect(
        page.getByRole("checkbox", { name: /Save animal sightings/ }),
      ).not.toBeChecked();
      await page.goto(origin + "/app/devices/" + device.id);
      await expect(reading).toContainText("Battery 64%");
      await expect(reading).toContainText("Reported");
      await page.getByRole("button", { name: "Edit device" }).click();
      const edit = page.getByRole("dialog", { name: "Edit device" });
      await edit
        .getByRole("checkbox", { name: /Save animal sightings/ })
        .check();
      const group = edit.getByRole("checkbox", { name: /Group routine clips/ });
      await expect(group).not.toBeChecked();
      await group.check();
      await edit
        .getByRole("checkbox", { name: "Fixture cat", exact: true })
        .check();
      await expect(
        edit.getByRole("combobox", { name: "Interval", exact: true }),
      ).toHaveValue("30");
      if (process.env.ROUTINE_SCREENSHOT) {
        await page.setViewportSize({ width: 390, height: 1100 });
        await edit.screenshot({ path: process.env.ROUTINE_SCREENSHOT });
      }
      await edit.getByRole("button", { name: "Save device" }).click();
      await expect(edit).not.toBeVisible();
      const endpoint = "/api/v1/devices/" + device.id;
      const rule = (await (await owner.get(endpoint)).json()).device
        .routineRule;
      expect(rule.minutes).toBe(30);
      expect(rule.petIds).toHaveLength(1);
      expect(
        (
          await visitor.patch(endpoint, {
            headers,
            data: { routineRule: rule },
          })
        ).status(),
      ).toBe(404);
      expect(
        (
          await owner.patch(endpoint, {
            headers,
            data: {
              routineRule: { minutes: 30, petIds: [crypto.randomUUID()] },
            },
          })
        ).status(),
      ).toBe(400);
      expect(
        (
          await owner.patch(endpoint, {
            headers,
            data: { recordSightings: false },
          })
        ).status(),
      ).toBe(200);
      expect(
        (await (await owner.get(endpoint)).json()).device.routineRule,
      ).toBeNull();
    } finally {
      await page.close();
    }
    const monitor = "/api/bridge/sightings",
      frame = monitor + "?deviceId=" + device.id;
    const worker = {
      headers: { Authorization: "Bearer isolated-test-only-bridge-token-2026" },
    };
    expect((await owner.get(monitor)).status()).toBe(401);
    const video = frame + "&video=1&after=" + Date.now();
    expect((await owner.get(video)).status()).toBe(401);
    expect((await owner.get(video, worker)).status()).toBe(404);
    expect((await owner.get(frame, worker)).status()).toBe(404);
    const enable = {
      headers,
      data: { name: device.name, location: "Room", recordSightings: true },
    };
    expect(
      (await visitor.patch("/api/v1/devices/" + device.id, enable)).status(),
    ).toBe(404);
    expect(
      (await owner.patch("/api/v1/devices/" + device.id, enable)).status(),
    ).toBe(200);
    expect(
      (await (await owner.get(monitor, worker)).json()).cameras,
    ).toContainEqual({ deviceId: device.id });
    // A live image source without streaming support must keep snapshot capture.
    expect((await owner.get(video, worker)).status()).toBe(409);
    const monitored = await owner.get(frame, worker);
    expect(monitored.headers()["content-type"]).toBe("image/jpeg");
    expect(monitored.headers()["x-niblie-motion"]).toBeUndefined();
    const check = async () =>
      (
        await owner.post(monitor, { ...worker, data: { deviceId: device.id } })
      ).json();
    expect(await check()).toEqual({ saved: true });
    const devicePath = "/api/v1/devices/" + device.id;
    const motion = {
      headers,
      data: { recordSightings: true, recordMotion: true },
    };
    expect((await visitor.patch(devicePath, motion)).status()).toBe(404);
    expect(
      (
        await owner.patch(devicePath, { headers, data: { recordMotion: true } })
      ).status(),
    ).toBe(400);
    expect((await owner.patch(devicePath, motion)).status()).toBe(200);
    expect((await owner.get(frame, worker)).headers()["x-niblie-motion"]).toBe(
      "1",
    );
    expect(await check()).toEqual({
      saved: true,
      motion: {
        threshold: expect.any(Number),
        minimumFrames: expect.any(Number),
      },
    });
    expect(
      (
        await owner.patch(devicePath, {
          headers,
          data: { recordSightings: false },
        })
      ).status(),
    ).toBe(200);
    expect((await owner.get(frame, worker)).status()).toBe(404);
    expect((await (await owner.get(devicePath)).json()).device).toMatchObject({
      recordSightings: false,
      recordMotion: false,
      lastDetectionCheck: null,
    });
    expect((await owner.patch(devicePath, motion)).status()).toBe(200);
    const oldWindow = new Date(Date.now() - 60000).toISOString();
    expect(
      (
        await owner.post(monitor, {
          ...worker,
          data: {
            deviceId: device.id,
            startedAt: oldWindow,
            endedAt: new Date().toISOString(),
          },
        })
      ).status(),
    ).toBe(409);
    const snapshot = await owner.get(`/api/v1/devices/${device.id}/snapshot`);
    expect(snapshot.status()).toBe(200);
    expect(await snapshot.body()).toEqual(image);
    expect(
      (await visitor.get(`/api/v1/devices/${device.id}/snapshot`)).status(),
    ).toBe(404);
    expect(
      (
        await owner.post("/api/v1/devices", {
          headers,
          data: {
            name: "Duplicate",
            kind: "camera",
            homeAssistantEntityId: "camera.fixture",
          },
        })
      ).status(),
    ).toBe(409);
    expect(
      (
        await owner.put(path, {
          headers,
          data: {
            url: `http://127.0.0.1:${address.port}`,
            token: "wrong-synthetic-token-for-isolated-tests",
          },
        })
      ).status(),
    ).toBe(502);
    expect(
      (await owner.get(`/api/v1/devices/${device.id}/snapshot`)).status(),
    ).toBe(200);
    // This event belongs to the current capture window. The earlier
    // pre-consent interval is separately checked above.
    motionAt = Date.now();
    const poll = async () => await (await owner.get(monitor, worker)).json();
    expect(
      (
        await (
          await owner.post(monitor, {
            ...worker,
            data: {
              deviceId: device.id,
              startedAt: new Date(motionAt).toISOString(),
              endedAt: new Date(motionAt + 1000).toISOString(),
            },
          })
        ).json()
      ).signal,
    ).toEqual({ at: motionAt, kinds: ["person"] });
    replay = { category: "motion", at: Date.now() - 30000 };
    expect((await poll()).cameras).toContainEqual({
      deviceId: device.id,
      recorded: true,
      motion: true,
    });
    replay = { category: "on_demand", at: Date.now() };
    expect((await poll()).cameras).toContainEqual({
      deviceId: device.id,
      recorded: true,
      motion: true,
    });
    replay.category = "motion";
    const batch = await poll();
    expect(JSON.stringify(batch)).not.toContain("opaque-private-1");
    const { event } = batch.cameras.find(
      (c: { deviceId: string }) => c.deviceId === device.id,
    );
    expect(event.at).toBe(replay.at);
    const sampled = frame + "&replay=" + event.key + "&at=" + event.at;
    expect((await owner.get(frame, worker)).status()).toBe(409);
    expect((await visitor.get(sampled)).status()).toBe(401);
    expect((await owner.get(sampled, worker)).status()).toBe(200);
    expect(
      (
        await owner.post(monitor, {
          ...worker,
          data: {
            deviceId: device.id,
            startedAt: new Date(event.at).toISOString(),
            replay: event.key,
          },
        })
      ).status(),
    ).toBe(200);
    // A different activity timestamp invalidates an in-flight replay.
    replay.at -= 1000;
    expect((await owner.get(sampled, worker)).status()).toBe(409);
    expect((await owner.delete(path, { headers })).status()).toBe(200);
    expect(
      (await owner.get(`/api/v1/devices/${device.id}/snapshot`)).status(),
    ).toBe(409);
    expect((await owner.get(frame, worker)).status()).toBe(404);
    expect((await (await owner.get(devicePath)).json()).device).toMatchObject({
      recordSightings: false,
      recordMotion: false,
      lastDetectionCheck: null,
    });
    await sqlite.execute({
      sql: "DELETE FROM device WHERE id=?",
      args: [device.id],
    });
    expect((await owner.get("/api/v1/households")).status()).toBe(200);
    expect(
      (
        await visitor.post("/api/v1/households", {
          headers,
          data: { id: householdId },
        })
      ).status(),
    ).toBe(404);
    const second = await owner.post("/api/v1/household", {
      headers,
      data: { name: "Second fixture home" },
    });
    expect(second.status()).toBe(201);
    const secondHome = await second.json();
    expect(
      (await (await owner.get("/api/v1/households")).json()).households,
    ).toHaveLength(2);
    expect(
      (
        await owner.post("/api/v1/households", {
          headers,
          data: { id: householdId },
        })
      ).status(),
    ).toBe(200);
    expect((await (await owner.get("/api/v1/household")).json()).id).toBe(
      householdId,
    );
    expect(
      (
        await owner.post("/api/v1/households", {
          headers,
          data: { id: secondHome.id },
        })
      ).status(),
    ).toBe(200);
    expect((await (await owner.get("/api/v1/pets")).json()).pets).toEqual([]);
    expect(
      (
        await owner.post("/api/v1/households", {
          headers,
          data: { id: householdId },
        })
      ).status(),
    ).toBe(200);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
