import { createHash } from "node:crypto";
import { and, eq, lt, ne } from "drizzle-orm";
import { db, saveOnContention } from "./db";
import { readDeviceDetails } from "./device-details";
import { HttpError } from "./http-error";
import {
  type Binding,
  feederBinding,
  inspectBinding,
  scheduledOutput,
} from "./local-feeder";
import {
  scheduledSummary,
  supportsLocalFeeding,
  type FeedReport,
} from "./manual-feed";
import { type devices, scheduledOutputs } from "./schema";

type Feeder = Pick<
  typeof devices.$inferSelect,
  "id" | "name" | "kind" | "enabled" | "model" | "householdId"
>;
type Lookup = Awaited<ReturnType<typeof readDeviceDetails>>;
type Output = typeof scheduledOutputs.$inferSelect;

function digest(...parts: (string | number)[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

// Never substitute another device's output after the operator changes the
// pairing. Keep the last valid sample through an outage or a manual feed.
async function observedOutput(binding: Binding) {
  const { householdId, deviceId, homeAssistantOrigin, homeAssistantDeviceId } =
    binding;
  const pairing = digest(
    householdId,
    deviceId,
    homeAssistantOrigin,
    homeAssistantDeviceId,
  );
  const scope = and(
    eq(scheduledOutputs.householdId, householdId),
    eq(scheduledOutputs.deviceId, deviceId),
  );
  const read = async () =>
    (
      await db
        .select()
        .from(scheduledOutputs)
        .where(and(scope, eq(scheduledOutputs.pairing, pairing)))
    )[0];
  const saved = await read();
  let sample;
  try {
    const { data } = await inspectBinding(binding, true);
    sample = scheduledOutput(data, binding);
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
  }
  if (!sample || (saved && saved.reportedAt >= sample.reportedAt)) return saved;
  const { reportedAt, expected, actual, message } = sample;
  const eventKey = digest(pairing, message);
  if (saved?.eventKey === eventKey) return saved;
  const next = { pairing, eventKey, reportedAt, expected, actual };
  // A slow response from an earlier poll must not reverse a newer result.
  await saveOnContention((writer) =>
    writer
      .insert(scheduledOutputs)
      .values({ deviceId, householdId, ...next })
      .onConflictDoUpdate({
        target: scheduledOutputs.deviceId,
        set: next,
        setWhere: and(
          scope,
          lt(scheduledOutputs.reportedAt, reportedAt),
          ne(scheduledOutputs.eventKey, eventKey),
        ),
      }),
  );
  return read();
}

export function latestScheduledReport(
  device: Pick<Feeder, "id" | "name">,
  details: ReturnType<Lookup>,
  observed?: Pick<Output, "reportedAt" | "expected" | "actual">,
): FeedReport | undefined {
  const { latestFeed, capturedAt } = details;
  const base = { deviceId: device.id, name: device.name };
  if (
    latestFeed &&
    (!observed ||
      (capturedAt && Date.parse(capturedAt) >= observed.reportedAt.getTime()))
  )
    return { ...base, ...latestFeed, capturedAt: capturedAt ?? null };
  if (!observed) return;
  const { reportedAt, expected, actual } = observed;
  const at = reportedAt.toISOString();
  return {
    ...base,
    time: at.slice(11, 16),
    capturedAt: at,
    status: expected === actual ? "success" : "failed",
    output: { expected, actual, summary: scheduledSummary(actual, expected) },
  };
}

// Clients only receive the device name, event time and portion counts.
// This path never calls a service on the feeder, even if controls are enabled.
export async function feedReports(householdDevices: Feeder[], lookup?: Lookup) {
  const details = lookup ?? (await readDeviceDetails());
  const reports: FeedReport[] = [];
  for (const device of householdDevices) {
    if (!device.enabled || !device.kind.includes("feeder")) continue;
    let binding: Binding | null = null;
    if (supportsLocalFeeding(device)) {
      try {
        binding = await feederBinding(device.householdId, device.id);
      } catch (err) {
        if (!(err instanceof HttpError)) throw err;
        // An invalid binding must not hide independent saved reports.
      }
    }
    const observed = binding ? await observedOutput(binding) : undefined;
    const report = latestScheduledReport(device, details(device.id), observed);
    if (report) reports.push(report);
  }
  return reports;
}
