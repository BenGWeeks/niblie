import { once } from "node:events";
import { createServer } from "node:http";
import { writeFile, rm } from "node:fs/promises";
import { randomUUID, randomBytes } from "node:crypto";
import {
  signedPortion,
  trialCommand,
} from "../../../services/plaf103-link/trial-wire";
import { createClient } from "@libsql/client";
import { expect, type APIRequestContext, type Browser } from "@playwright/test";
import type { FeedReview } from "../src/lib/manual-feed";

export async function checkLocalFeeder(
  owner: APIRequestContext,
  visitor: APIRequestContext,
  origin: string,
  browser: Browser,
) {
  if (process.env.TEST_BASE_URL)
    throw Error("Isolated test database required.");
  const localFile = "./data/test-feeder.local.json",
    sqlite = createClient({ url: "file:./data/test.db" });
  const token = "synthetic-only-test-feeder-token",
    target = "a".repeat(32);
  const headers = { Origin: origin };
  const commands: unknown[] = [];
  const initial = {
    device: target,
    state: "unknown",
    type: null,
    feedType: null,
    expected: null,
    actual: null,
    short: null,
    message: null,
  };
  let row: Record<string, unknown> = { ...initial };
  let service = true;
  let hasSignedAction = false;
  const trialCalls: {
    device_id: string;
    cmd: string;
    payload: { request: string; issued: number; signature: string };
    wait_for_ack: boolean;
  }[] = [];
  let holdReceiptWrite = false;
  let lockReleased: Promise<void> | undefined;
  let beforeReply: (() => Promise<void>) | undefined;
  let scenario: "output" | "short" | "disconnect" | "no-output" = "output";
  let now = Date.now();
  const server = createServer(async (req, res) => {
    if (req.headers.authorization !== "Bearer " + token) {
      res.writeHead(403);
      res.end();
      return;
    }
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/states") {
      res.end("[]");
      return;
    }
    if (req.url === "/api/services" && req.method === "GET") {
      res.end(
        JSON.stringify(
          service
            ? [
                {
                  domain: "petlibro_local",
                  services: {
                    feed: { fields: { device_id: {}, portions: {} } },
                    ...(hasSignedAction
                      ? {
                          send_command: {
                            fields: {
                              device_id: {},
                              cmd: {},
                              payload: {},
                              wait_for_ack: {},
                            },
                          },
                        }
                      : {}),
                  },
                },
              ]
            : [],
        ),
      );
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    if (req.url === "/api/template" && req.method === "POST") {
      const { template } = JSON.parse(body);
      const change = beforeReply;
      beforeReply = undefined;
      if (change) await change();
      if (
        !template.includes('integration_entities("petlibro_local")') ||
        !template.includes("PLAF103")
      ) {
        res.writeHead(400);
        res.end();
        return;
      }
      res.end(
        JSON.stringify({ now: new Date(now).toISOString(), rows: [row] }),
      );
      return;
    }
    if (
      req.method === "POST" &&
      req.url === "/api/services/petlibro_local/send_command"
    ) {
      trialCalls.push(JSON.parse(body));
      // ACK immediately. A real PLAF103 sent its first GRAIN_END after 20s.
      res.end("[]");
      setTimeout(() => {
        now += 20429;
        row = {
          ...initial,
          state: new Date(now).toISOString(),
          type: "grain_dispensed",
          feedType: 2,
          expected: 1,
          actual: 1,
          short: false,
          message: randomUUID(),
          deviceTime: Math.floor((now - 2000) / 1000),
        };
      }, 20429);
      return;
    }
    if (
      req.method === "POST" &&
      req.url === "/api/services/petlibro_local/feed"
    ) {
      const payload = JSON.parse(body);
      commands.push(payload);
      if (scenario === "disconnect") {
        res.destroy();
        return;
      }
      if (scenario !== "no-output") {
        now += 1000;
        row = {
          ...initial,
          state: new Date(now).toISOString(),
          type: "grain_dispensed",
          feedType: 2,
          expected: payload.portions,
          actual: scenario === "short" ? 1 : payload.portions,
          short: scenario === "short",
          message: randomUUID(),
        };
      }
      if (holdReceiptWrite) {
        holdReceiptWrite = false;
        // Simulate a busy local worker after the request is already sent.
        // Keep the read side available, and outlast the first SQLite timeout.
        const lock = await sqlite.transaction("write");
        lockReleased = new Promise<void>((resolve, reject) => {
          setTimeout(() => lock.rollback().then(resolve, reject), 650);
        });
      }
      setTimeout(() => res.end("[]"), 90);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Missing test server");
  const url = "http://127.0.0.1:" + address.port;
  const page = await browser.newPage({
    viewport: { width: 390, height: 810 },
    storageState: await owner.storageState(),
  });
  async function add(kind: string, model: string, name: string) {
    const r = await owner.post("/api/v1/devices", {
      headers,
      data: { kind, model, name },
    });
    expect(r.status()).toBe(201);
    return (await r.json()).device.id as string;
  }
  try {
    // The test process and the web server use separate SQLite connections.
    // Wait for an in-progress web write before moving the fixture clock or roles.
    await sqlite.execute("PRAGMA busy_timeout = 5000");
    const deviceId = await add("feeder", "PLAF103", "Meadow feeder");
    const camera = await add("camera-feeder", "PLAF203", "Other feeder");
    const other = await add("feeder", "PLAF103", "Unpaired feeder");
    const list = await (await owner.get("/api/v1/devices")).json();
    expect(
      list.devices.find((d: { id: string }) => d.id === deviceId).localFeeding,
    ).toEqual({ supported: true, note: null });
    expect(
      list.devices.find((d: { id: string }) => d.id === camera).localFeeding,
    ).toEqual({
      supported: false,
      note: expect.stringContaining("video only"),
    });
    const householdId = (await (await owner.get("/api/v1/household")).json())
      .id;
    const config = {
      householdId,
      deviceId,
      homeAssistantOrigin: url,
      homeAssistantDeviceId: target,
      maxPortions: 3,
      enabled: false,
    };
    const write = async (fields: object = {}) =>
      writeFile(localFile, JSON.stringify({ ...config, ...fields }), {
        mode: 0o600,
      });
    await write();
    const base = "/api/v1/devices/" + deviceId,
      path = base + "/dispense";
    const post = (data: object, client = owner) =>
      client.post(path, { headers, data });
    const review = async (portions = 1, client = owner) => {
      const result = await post({ action: "review", portions }, client);
      expect(result.status(), await result.text()).toBe(200);
      const { id, expires, proof } = (await result.json()) as FeedReview;
      return { action: "confirm", id, portions, expires, proof };
    };
    // Move the whole device history together so receipts retain their order.
    const advance = async () => {
      now += 150000;
      await sqlite.execute({
        sql: "UPDATE manual_feed SET requested_at=requested_at-150000,completed_at=completed_at-150000,checked_at=checked_at-150000 WHERE device_id=?",
        args: [deviceId],
      });
    };
    const connect = await owner.put("/api/v1/integrations/home-assistant", {
      headers,
      data: { url, token },
    });
    expect(connect.status()).toBe(200);
    expect((await visitor.get(path)).status()).toBe(404);
    expect(
      (await (await owner.get(path.replace(deviceId, other))).json()).link,
    ).toBeUndefined();
    expect(
      (await post({ action: "review", portions: 1 }, visitor)).status(),
    ).toBe(404);
    expect(
      (
        await owner.post(path.replace(deviceId, camera), {
          headers,
          data: { action: "review", portions: 1 },
        })
      ).status(),
    ).toBe(409);
    expect((await owner.get(path.replace(deviceId, camera))).status()).toBe(
      409,
    );
    expect(
      (await (await owner.get(path.replace(deviceId, other))).json()).ready,
    ).toBe(false);
    expect((await post({ action: "review", portions: 1 })).status()).toBe(409);
    expect(
      (
        await owner.post(path, {
          headers: { Origin: "https://unrelated.invalid" },
          data: { action: "review", portions: 1 },
        })
      ).status(),
    ).toBe(403);
    // A paired device can report output before any commands are enabled.
    const locked = await owner.get(path);
    expect(locked.headers()["cache-control"]).toContain("no-store");
    expect(await locked.json()).toMatchObject({
      ready: false,
      maxPortions: 0,
      link: {
        state: "online",
        checkedAt: new Date(now).toISOString(),
        lastOutput: null,
      },
    });
    row = {
      ...initial,
      state: new Date(now - 1200000).toISOString(),
      type: "grain_dispensed",
      feedType: 1,
      actual: 1,
      expected: 2,
      short: true,
      message: "sensitive-event-id",
    };
    const monitored = await owner.get(path);
    expect((await monitored.json()).link.lastOutput).toEqual({
      at: row.state,
      summary: "Scheduled · 1 of 2 portions",
    });
    for (const secret of [target, token, url, "sensitive-event-id"])
      expect(await monitored.text()).not.toContain(secret);
    const alertsPath = "/api/v1/notifications/feeding";
    const readBanners = async (user = owner) => {
      const response = await user.get(alertsPath);
      expect(response.status()).toBe(200);
      expect(response.headers()["cache-control"]).toContain("no-store");
      for (const secret of [target, token, url, "sensitive-event-id"])
        expect(await response.text()).not.toContain(secret);
      return response.json();
    };
    const changeBanner = (alertId: string, dismissed: boolean, user = owner) =>
      user.patch(alertsPath, { headers, data: { alertId, dismissed } });
    const scheduleAlerts = async (user = owner) =>
      (await readBanners(user)).alerts.filter(
        (a: { deviceId: string }) => a.deviceId === deviceId,
      );
    const shortFeed = {
      name: "Meadow feeder",
      capturedAt: row.state,
      status: "failed",
      output: {
        expected: 2,
        actual: 1,
        summary: "Short scheduled feed · 1 of 2 portions",
      },
    };
    expect(await scheduleAlerts()).toMatchObject([shortFeed]);
    expect(await scheduleAlerts(visitor)).toEqual([]);
    const [{ alertId }] = await scheduleAlerts();
    expect(alertId).toMatch(/^[a-f0-9]{64}$/);
    expect((await changeBanner(alertId, true, visitor)).status()).toBe(409);
    expect(
      (
        await owner.patch(alertsPath, {
          headers: { Origin: "https://untrusted.example" },
          data: { alertId, dismissed: true },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await owner.patch(alertsPath, {
          headers,
          data: { alertId, dismissed: true, memberId: "another" },
        })
      ).status(),
    ).toBe(400);
    expect((await changeBanner(alertId, true)).status()).toBe(200);
    expect((await changeBanner(alertId, true)).status()).toBe(200);
    expect(await scheduleAlerts()).toEqual([]);
    expect((await readBanners()).dismissed).toMatchObject([shortFeed]);
    expect((await readBanners(visitor)).dismissed).toEqual([]);
    // A hidden banner must leave the feeder's actual status visible.
    const firstFeed = { ...row };
    await page.goto(origin + "/app/devices/" + deviceId);
    await expect(
      page.getByRole("alert").filter({ hasText: "Short scheduled feed" }),
    ).toContainText("1 of 2 portions");
    const lockedPanel = page.getByRole("region", { name: "Manual dispensing" });
    await expect(lockedPanel).toContainText("switched off");
    await expect(
      lockedPanel.getByRole("button", { name: "Review feed" }),
    ).toHaveCount(0);
    const detail = lockedPanel.locator("details");
    await detail.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(
      detail.getByText("Scheduled · 1 of 2 portions", { exact: false }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await detail.locator("summary").blur();
    if (process.env.FEEDER_SCREENSHOTS)
      await lockedPanel.locator("..").screenshot({
        path: process.env.FEEDER_SCREENSHOTS + "/connection.png",
      });
    for (const width of [320, 768, 1280, 390]) {
      await page.setViewportSize({ width, height: 850 });
      expect(
        await detail.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }
    row = { ...initial };
    await lockedPanel.getByRole("button", { name: "Refresh status" }).click();
    await expect(detail).toContainText("No output reported yet");
    if (process.env.FEEDER_SCREENSHOTS)
      await lockedPanel.locator("..").screenshot({
        path: process.env.FEEDER_SCREENSHOTS + "/monitor.png",
      });
    row = { ...initial, state: "unavailable" };
    await lockedPanel.getByRole("button", { name: "Refresh status" }).click();
    await expect(detail.locator("summary")).toContainText("Offline");
    await expect(detail).not.toContainText("Scheduled");
    expect(await scheduleAlerts()).toEqual([]);
    expect((await changeBanner(alertId, false)).status()).toBe(200);
    expect(await scheduleAlerts()).toMatchObject([shortFeed]);
    // An unrelated feed, a retransmission, a delayed result and an
    // incomplete result must not clear a previously observed failure.
    const later = {
      ...firstFeed,
      state: new Date(now - 2000).toISOString(),
      actual: 2,
      short: false,
      message: "second-report",
    };
    for (const patch of [
      { feedType: 2 },
      { device: "another" },
      { message: firstFeed.message },
      { state: new Date(now - 2400000).toISOString() },
      { expected: null },
    ]) {
      row = { ...later, ...patch };
      expect(await scheduleAlerts()).toMatchObject([shortFeed]);
    }
    expect((await changeBanner(alertId, true)).status()).toBe(200);
    row = {
      ...firstFeed,
      state: new Date(now - 10000).toISOString(),
      message: "distinct-failure",
    };
    expect(await scheduleAlerts()).toMatchObject([
      { ...shortFeed, capturedAt: row.state },
    ]);
    expect((await readBanners()).dismissed).toEqual([]);
    expect((await changeBanner(alertId, true)).status()).toBe(409);
    await write({ homeAssistantDeviceId: "c".repeat(32) });
    expect(await scheduleAlerts()).toEqual([]);
    await write();
    row = later;
    expect(await scheduleAlerts()).toEqual([]);
    expect(
      (await (await owner.get(base)).json()).details.latestFeed.status,
    ).toBe("success");
    const savedOutput = await sqlite.execute({
      sql: "SELECT * FROM scheduled_output WHERE device_id=?",
      args: [deviceId],
    });
    expect(savedOutput.rows).toHaveLength(1);
    for (const secret of [target, token, url, "second-report"])
      expect(JSON.stringify(savedOutput.rows)).not.toContain(secret);
    expect(commands).toHaveLength(0);
    await page.goto("about:blank");
    row = { ...initial };
    for (const role of ["editor", "viewer"]) {
      await sqlite.execute({
        sql: "UPDATE member SET role=? WHERE organization_id=?",
        args: [role, householdId],
      });
      expect((await owner.get(path)).status()).toBe(403);
      expect((await post({ action: "review", portions: 1 })).status()).toBe(
        403,
      );
    }
    await sqlite.execute({
      sql: "UPDATE member SET role='owner' WHERE organization_id=?",
      args: [householdId],
    });
    await write({
      enabled: true,
      homeAssistantOrigin: "https://example.invalid",
    });
    expect((await (await owner.get(path)).json()).ready).toBe(false);
    await write({ enabled: true });
    service = false;
    expect((await (await owner.get(path)).json()).ready).toBe(false);
    service = true;
    row = { ...initial, state: "unavailable" };
    expect((await post({ action: "review", portions: 1 })).status()).toBe(409);
    row = { ...initial, device: "b".repeat(32) };
    expect((await post({ action: "review", portions: 1 })).status()).toBe(409);
    row = { ...initial };
    const controls = await owner.get(path);
    expect(await controls.json()).toMatchObject({
      ready: true,
      maxPortions: 3,
      gramsPerPortion: null,
    });
    expect(await controls.text()).not.toContain(target);
    expect(await controls.text()).not.toContain(token);
    for (const portions of [0, -1, 1.5, 4, 11, "1"])
      expect((await post({ action: "review", portions })).status()).toBe(400);
    expect(
      (
        await post({ action: "review", portions: 1, device_id: target })
      ).status(),
    ).toBe(400);
    // Revocation during the final remote check must take effect before a claim.
    const inFlight = await review();
    beforeReply = async () => {
      await sqlite.execute({
        sql: "UPDATE member SET role='viewer' WHERE organization_id=?",
        args: [householdId],
      });
    };
    expect((await post(inFlight)).status()).toBe(403);
    await sqlite.execute({
      sql: "UPDATE member SET role='owner' WHERE organization_id=?",
      args: [householdId],
    });
    beforeReply = () => write({ enabled: false });
    expect((await post(inFlight)).status()).toBe(409);
    await write({ enabled: true });
    beforeReply = async () => {
      await sqlite.execute({
        sql: "UPDATE home_assistant_connection SET updated_at=updated_at+1000 WHERE household_id=?",
        args: [householdId],
      });
    };
    expect((await post(inFlight)).status()).toBe(409);
    expect((await post(inFlight)).status()).toBe(409);
    expect(commands).toHaveLength(0);
    const stale = await review();
    expect((await post({ ...stale, portions: 2 })).status()).toBe(409);
    expect((await post({ ...stale, expires: 1 })).status()).toBe(409);
    const food = await owner.post("/api/v1/foods", {
      headers,
      data: { name: "Fixture pellets", brand: "Sample" },
    });
    const { foodId } = await food.json();
    expect(
      (
        await owner.put(base + "/food", {
          headers,
          data: { foodId, calibrationId: null },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await owner.post(base + "/food/calibration", {
          headers,
          data: { foodId, portionCount: 2, portionGrams: 25 },
        })
      ).status(),
    ).toBe(201);
    expect((await post(stale)).status()).toBe(409);
    expect(commands).toHaveLength(0);
    await page.goto(origin + "/app/devices/" + deviceId);
    const control = page.getByRole("region", { name: "Manual dispensing" });
    await expect(control.locator("summary")).toContainText("Online");
    await control.getByLabel("Portions").selectOption("2");
    await control.getByRole("button", { name: "Review feed" }).click();
    const dialog = page.getByRole("dialog", { name: "Confirm manual feed" });
    await expect(dialog).toContainText("2 portions · about 25 g");
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    if (process.env.FEEDER_SCREENSHOTS)
      await page.screenshot({
        path: process.env.FEEDER_SCREENSHOTS + "/review.png",
      });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect(commands).toHaveLength(0);
    await control.getByRole("button", { name: "Review feed" }).click();
    await dialog.getByRole("button", { name: "Dispense 2 portions" }).click();
    await expect(
      control.getByRole("region", { name: "Manual feeds" }),
    ).toContainText("Feeder reported 2 portions");
    expect(commands).toEqual([{ device_id: target, portions: 2 }]);
    const first = (await (await owner.get(path)).json()).history[0];
    expect(first).toMatchObject({
      status: "reported",
      estimatedGrams: 25,
      reportedPortions: 2,
    });
    expect((await post({ action: "review", portions: 1 })).status()).toBe(409);
    await page.setViewportSize({ width: 1280, height: 960 });
    if (process.env.FEEDER_SCREENSHOTS)
      await page.screenshot({
        path: process.env.FEEDER_SCREENSHOTS + "/device.png",
        fullPage: true,
      });
    await page.goto(origin + "/app");
    await expect(
      page.getByRole("region", { name: "Activity timeline" }),
    ).toContainText("Feeder reported 2 portions");
    await page.goto("about:blank");
    const date = first.requestedAt.slice(0, 10);
    const deviceDay = "/api/v1/day?date=" + date + "&timeZone=UTC&deviceId=";
    expect(
      (await (await owner.get(deviceDay + deviceId)).json()).feeds,
    ).toContainEqual(expect.objectContaining({ id: first.id, deviceId }));
    expect((await (await owner.get(deviceDay + other)).json()).feeds).toEqual(
      [],
    );
    const anotherDay = await visitor.get(
      "/api/v1/day?date=" + date + "&timeZone=UTC",
    );
    expect((await anotherDay.json()).feeds).toHaveLength(0);
    await advance();

    // A second adult's independent review cannot bypass the atomic claim.
    const otherHome = (await (await visitor.get("/api/v1/household")).json())
      .id;
    await sqlite.execute({
      sql: "UPDATE member SET role='admin', organization_id=? WHERE organization_id=?",
      args: [householdId, otherHome],
    });
    await sqlite.execute({
      sql: "UPDATE session SET active_organization_id=? WHERE user_id IN (SELECT user_id FROM member WHERE organization_id=? AND role='admin')",
      args: [householdId, householdId],
    });
    const ownerIntent = await review(2),
      otherIntent = await review(2, visitor);
    expect((await post(ownerIntent, visitor)).status()).toBe(409);
    scenario = "short";
    holdReceiptWrite = true;
    const together = await Promise.all([
      post(ownerIntent),
      post(otherIntent, visitor),
    ]);
    expect(lockReleased).toBeDefined();
    await lockReleased;
    expect(together.map((r) => r.status()).sort()).toEqual([200, 409]);
    const selected = together[0].status() === 200 ? 0 : 1;
    const partial = await together[selected].json();
    expect(partial).toMatchObject({
      status: "short",
      reportedPortions: 1,
      needsCheck: true,
    });
    expect(commands).toHaveLength(2);
    // A successful response must also be visible to an independent worker.
    const persisted = await sqlite.execute({
      sql: "SELECT status,reported_portions FROM manual_feed WHERE id=?",
      args: [partial.id],
    });
    expect(persisted.rows[0]).toMatchObject({
      status: "short",
      reported_portions: 1,
    });
    const replay = await (selected === 0
      ? post(ownerIntent)
      : post(otherIntent, visitor));
    expect(await replay.json()).toMatchObject({
      id: partial.id,
      status: "short",
    });
    expect(commands).toHaveLength(2);
    const pending = async () => (await readBanners()).checks;
    expect(await pending()).toMatchObject([
      {
        id: partial.id,
        deviceId,
        summary: "Short feed · 1 of 2 portions reported",
      },
    ]);
    // Hide, undo and restore the same check on different surfaces. None
    // of these actions can clear the safety hold or affect another member.
    await page.goto(origin + "/app");
    const warnings = page.getByRole("region", { name: "Household alerts" });
    await expect(warnings).toContainText(
      "Short feed · 1 of 2 portions reported",
    );
    const dismiss = warnings.getByRole("button", {
      name: "Dismiss alert for Meadow feeder",
    });
    await dismiss.click();
    await expect(warnings.getByRole("alert")).toHaveCount(0);
    await warnings.getByRole("button", { name: "Undo" }).click();
    await expect(dismiss).toBeVisible();
    await dismiss.click();
    await expect(warnings.getByRole("button", { name: "Undo" })).toBeVisible();
    await page.reload();
    await expect(page.locator(".day-navigation")).toBeVisible();
    await expect(warnings).toHaveCount(0);
    expect(await pending()).toEqual([]);
    expect((await readBanners(visitor)).checks).toMatchObject([
      { id: partial.id },
    ]);
    const [{ alertId: manualId }] = (await readBanners()).dismissed;
    expect((await (await owner.get(path)).json()).history[0]).toMatchObject({
      id: partial.id,
      needsCheck: true,
      checkedAt: null,
    });
    expect((await post({ action: "review", portions: 1 })).status()).toBe(409);
    expect(commands).toHaveLength(2);
    await page.goto(origin + "/app/notifications");
    const restore = page.getByRole("button", {
      name: "Restore alert for Meadow feeder",
    });
    await restore.click();
    await expect(restore).toHaveCount(0);
    await page.goto(origin + "/app/devices");
    await expect(dismiss).toBeVisible();
    await dismiss.click();
    await expect(warnings.getByRole("button", { name: "Undo" })).toBeVisible();
    await warnings.getByRole("button", { name: "Undo" }).click();
    await warnings.getByRole("link", { name: "View feeder" }).click();
    expect((await changeBanner(manualId, true)).status()).toBe(200);
    await expect(
      control.getByRole("button", { name: "Review feed" }),
    ).toHaveCount(0);
    await advance();
    expect((await post({ action: "review", portions: 1 })).status()).toBe(409);
    expect(
      (
        await post({ action: "checked", id: partial.id, bowlChecked: false })
      ).status(),
    ).toBe(400);
    await control.getByRole("button", { name: "Record bowl check" }).click();
    const check = page.getByRole("dialog", { name: "Record bowl check" });
    await expect(check.getByRole("button", { name: "Cancel" })).toBeFocused();
    await check.getByRole("button", { name: "I checked the bowl" }).click();
    await expect(control).toContainText("Bowl checked");
    await expect(
      control.getByRole("button", { name: "Review feed" }),
    ).toBeEnabled();
    expect(commands).toHaveLength(2);
    await page.close();
    expect(await pending()).toEqual([]);
    expect((await readBanners()).dismissed).toEqual([]);
    expect((await changeBanner(manualId, false)).status()).toBe(409);
    scenario = "disconnect";
    const lost = await review();
    const unknown = await post(lost);
    expect(await unknown.json()).toMatchObject({
      status: "unknown",
      needsCheck: true,
      reportedPortions: null,
    });
    expect(await pending()).toMatchObject([{ id: lost.id }]);
    await advance();
    expect((await post({ action: "review", portions: 1 })).status()).toBe(409);
    expect((await post(lost)).status()).toBe(200);
    expect(commands).toHaveLength(3);
    await post({ action: "checked", id: lost.id, bowlChecked: true });
    scenario = "no-output";
    const noEvent = await review();
    // The adapter deliberately waits up to 45 seconds for physical output.
    const ackOnly = await owner.post(path, {
      headers,
      data: noEvent,
      timeout: 65000,
    });
    expect(await ackOnly.json()).toMatchObject({
      status: "unknown",
      needsCheck: true,
      reportedPortions: null,
    });
    expect(commands).toHaveLength(4);
    // Simulate a crash after reserving the request. A stale claim remains
    // uncertain and can only be acknowledged after a physical bowl check.
    await advance();
    await sqlite.execute({
      sql: "UPDATE manual_feed SET requested_at=requested_at-3600000 WHERE id=?",
      args: [noEvent.id],
    });
    await sqlite.execute({
      sql: "UPDATE manual_feed SET status='sending', completed_at=NULL WHERE id=? AND device_id=?",
      args: [noEvent.id, deviceId],
    });
    expect((await (await owner.get(path)).json()).history[0]).toMatchObject({
      status: "unknown",
      needsCheck: true,
    });
    expect((await post({ action: "review", portions: 1 })).status()).toBe(409);
    expect(await (await post(noEvent)).json()).toMatchObject({
      status: "unknown",
      needsCheck: true,
    });
    expect(commands).toHaveLength(4);
    // A separately armed single-use trial has no fallback to the raw action.
    now = Date.now();
    row = { ...initial };
    const trial = {
      key: randomBytes(32).toString("hex"),
      starts: now - 10000,
      expires: now + 220000,
    };
    const issuePath = path.replace(deviceId, other);
    const arm = { deviceId: other, enabled: true, maxPortions: 1, trial };
    const oneReview = () =>
      owner.post(issuePath, {
        headers,
        data: { action: "review", portions: 1 },
      });
    await write(arm);
    expect((await oneReview()).status()).toBe(409);
    hasSignedAction = true;
    await write({ ...arm, emptyHopper: true });
    const dry = await oneReview();
    expect(await dry.json()).toMatchObject({
      emptyHopper: true,
      description: "Empty hopper test · runs the motor once",
    });
    expect(trialCalls).toHaveLength(0);
    await write({
      ...arm,
      trial: { ...trial, starts: now - 50000, expires: now - 1 },
    });
    expect((await oneReview()).status()).toBe(409);
    await write({ ...arm, maxPortions: 2 });
    expect((await oneReview()).status()).toBe(503);
    await write(arm);
    expect(
      (
        await owner.post(issuePath, {
          headers,
          data: { action: "review", portions: 2 },
        })
      ).status(),
    ).toBe(400);
    const details = await owner.get(issuePath);
    expect(await details.json()).toMatchObject({
      ready: true,
      supervisedUntil: new Date(trial.expires).toISOString(),
      maxPortions: 1,
    });
    const intent = await oneReview();
    for (const value of [trial.key, token, target]) {
      expect(await intent.text()).not.toContain(value);
      expect(await details.text()).not.toContain(value);
    }
    const pendingReview = await intent.json();
    const once = {
      action: "confirm",
      id: pendingReview.id,
      proof: pendingReview.proof,
      expires: pendingReview.expires,
      portions: 1,
    };
    // Swapping the trial after review invalidates the proof.
    await write({
      ...arm,
      trial: { ...trial, key: randomBytes(32).toString("hex") },
    });
    expect(
      (await owner.post(issuePath, { headers, data: once })).status(),
    ).toBe(409);
    expect(trialCalls).toHaveLength(0);
    await write(arm);
    const testPage = await browser.newPage({
      storageState: await owner.storageState(),
      viewport: { width: 390, height: 812 },
    });
    try {
      await testPage.goto(origin + "/app/devices/" + other);
      const panel = testPage.getByRole("region", { name: "Manual dispensing" });
      await expect(panel).toContainText("Supervised test · 1 portion");
      await panel.getByRole("button", { name: "Review feed" }).click();
      const modal = testPage.getByRole("dialog", {
        name: "Confirm manual feed",
      });
      await expect(modal).toContainText("Supervised test · 1 portion");
      await expect(modal.getByRole("button", { name: "Cancel" })).toBeFocused();
      if (process.env.FEEDER_SCREENSHOTS)
        await testPage.screenshot({
          path: process.env.FEEDER_SCREENSHOTS + "/supervision.png",
        });
      await modal.getByRole("button", { name: "Dispense 1 portion" }).click();
      await expect(panel).toContainText(
        "Supervised test · Feeder reported 1 portion",
        { timeout: 40000 },
      );
      await expect(
        panel.getByRole("button", { name: "Review feed" }),
      ).toHaveCount(0);
    } finally {
      await testPage.close();
    }
    expect(trialCalls).toHaveLength(1);
    const [{ payload }] = trialCalls;
    const history = (await (await owner.get(issuePath)).json()).history;
    expect(history[0]).toMatchObject({
      purpose: "supervised",
      reportedAt: row.state,
      status: "reported",
      summary: "Supervised test · Feeder reported 1 portion",
    });
    expect(trialCalls[0]).toEqual({
      device_id: target,
      cmd: trialCommand,
      wait_for_ack: true,
      payload: signedPortion(trial, target, history[0].id, payload.issued),
    });
    expect(
      (await owner.post(issuePath, { headers, data: once })).status(),
    ).toBe(409);
    expect((await oneReview()).status()).toBe(409);
    expect(trialCalls).toHaveLength(1);
    expect(commands).toHaveLength(4);
  } finally {
    await page.close();
    await rm(localFile, { force: true });
    sqlite.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
