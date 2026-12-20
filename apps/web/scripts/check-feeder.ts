// Local operator diagnostic. Never writes a binding or invokes any HA service.
import { and, eq } from "drizzle-orm";
import { db, sqlite } from "../src/lib/db";
import { devices } from "../src/lib/schema";
import { readDeviceDetails } from "../src/lib/device-details";
import { homeAssistantConnection } from "../src/lib/home-assistant";
import {
  feederBinding,
  feedLink,
  inspectFeeders,
  readyFeeder,
} from "../src/lib/local-feeder";
import { HttpError } from "../src/lib/http-error";

async function inspect() {
  const id = process.argv[2];
  const found = await db
    .select()
    .from(devices)
    .where(
      and(
        eq(devices.kind, "feeder"),
        eq(devices.model, "PLAF103"),
        id ? eq(devices.id, id) : undefined,
      ),
    )
    .limit(2);
  if (found.length !== 1)
    throw new HttpError(
      400,
      "Specify one PLAF103 with its Niblie device ID from the device page URL.",
    );
  const device = found[0];
  const details = (await readDeviceDetails())(device.id);
  const b = await feederBinding(device.householdId, device.id);
  const connection = await homeAssistantConnection(device.householdId);
  if (b && b.homeAssistantOrigin !== connection.url)
    throw new HttpError(
      409,
      "The configured Home Assistant address changed. Recheck the binding.",
    );
  const info = await inspectFeeders(connection, !!b?.trial);
  const rows = b
    ? info.rows.filter((r) => r.device === b.homeAssistantDeviceId)
    : [];
  const link = b ? feedLink(info, b) : null;
  const online = link?.state === "online";
  let ready = false;
  let blocked = "";
  if (device.enabled && b) {
    try {
      readyFeeder({ connection, binding: b, data: info });
      ready = true;
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      blocked = error.message;
    }
  }
  console.log(
    JSON.stringify(
      {
        model: device.model,
        lastSavedFirmware: details.firmware ?? null,
        snapshotDate: details.capturedAt?.slice(0, 10) ?? null,
        savedSchedules: details.feedingPlans?.length ?? 0,
        savedReport: details.latestFeed?.status ?? null,
        enabledInNiblie: device.enabled,
        localFeedAction: info.action,
        localOutputEntities: info.rows.length,
        bound: !!b,
        bindingEnabled: b?.enabled ?? false,
        supervisedUntil: b?.trial
          ? new Date(b.trial.expires).toISOString()
          : null,
        pairedEventFound: rows.length === 1,
        pairedEventAvailable: online,
        link,
        maxPortions: b?.maxPortions ?? null,
      },
      null,
      2,
    ),
  );
  if (!info.action)
    console.log(
      "Petlibro Local is missing or does not expose the PLAF103 feed action.",
    );
  else if (!b) console.log("No operator binding for this feeder.");
  else if (rows.length !== 1)
    console.log(
      "Check the pairing. Expected one matching output event in Home Assistant.",
    );
  else if (link?.state === "unverified")
    console.log("Could not verify the feeder state in Home Assistant.");
  else if (!online)
    console.log(
      "The paired output event is offline. Check the feeder’s MQTT connection.",
    );
  else if (!ready)
    console.log(blocked || "Read-only mode. Local dispensing is disabled.");
  else
    console.log(
      "Local connection detected. Review and confirmation still require the app.",
    );
  console.log("No feeder commands were sent.");
  if (!ready) process.exitCode = 2;
}

try {
  await inspect();
} catch (err) {
  console.error(
    err instanceof HttpError
      ? err.message
      : "Could not verify local feeding. Check the server and Home Assistant connection.",
  );
  process.exitCode = 1;
} finally {
  sqlite.close();
}
